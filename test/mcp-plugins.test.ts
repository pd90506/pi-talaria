// MCP connectors and the Plugins page's routes: a server added in the settings, an OAuth sign-in that comes back to the
// app's own address (and survives the module loading again in between), its tools as Pi's, and skills added from the
// page. The MCP server and its authorization server are mocks on loopback.
import { cleanUp, openApp, scriptedModel, until } from "./helpers.ts";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createHandler } from "../src/server/http.ts";
import { callbackUrl, parseServers } from "../src/server/extensions/mcp.ts";

let app: Awaited<ReturnType<typeof openApp>>;
let server: Server;
let mock: Server;
let base = "";
let mockBase = "";
const TOKEN = "mock-access-token";
const calls: string[] = [];

/** A remote MCP server that needs a bearer token, and the OAuth server that hands it out. */
function mockServer(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url ?? "/", mockBase);

    const json = (status: number, body: unknown, headers: Record<string, string> = {}) => {
        response.writeHead(status, { "content-type": "application/json", ...headers });
        response.end(JSON.stringify(body));
    };

    let text = "";

    request.on("data", (chunk) => (text += chunk));
    request.on("end", () => {
        calls.push(`${request.method} ${url.pathname}`);

        if (url.pathname.startsWith("/.well-known/oauth-protected-resource")) {
            return json(200, { resource: `${mockBase}/mcp`, authorization_servers: [mockBase] });
        }

        if (url.pathname.startsWith("/.well-known/oauth-authorization-server")) {
            return json(200, {
                issuer: mockBase,
                authorization_endpoint: `${mockBase}/authorize`,
                token_endpoint: `${mockBase}/token`,
                registration_endpoint: `${mockBase}/register`,
                response_types_supported: ["code"],
                grant_types_supported: ["authorization_code", "refresh_token"],
                code_challenge_methods_supported: ["S256"],
                token_endpoint_auth_methods_supported: ["none"],
            });
        }

        if (url.pathname === "/register") {
            const body = JSON.parse(text) as Record<string, unknown>;

            return json(201, { ...body, client_id: "mock-client" });
        }

        if (url.pathname === "/token") {
            const form = new URLSearchParams(text);

            if (form.get("code") !== "good-code") {
                return json(400, { error: "invalid_grant" });
            }

            return json(200, { access_token: TOKEN, token_type: "Bearer", expires_in: 3600 });
        }

        // Zotero's web API: whose key this is.
        if (url.pathname === "/keys/goodzoterokey1") {
            return json(200, { key: "goodzoterokey1", userID: 4242, username: "reader" });
        }

        if (url.pathname.startsWith("/keys/")) {
            return json(403, {});
        }

        if (url.pathname !== "/mcp") {
            return json(404, {});
        }

        // Like Notion's server: an API key (not its own OAuth token) is refused outright.
        if (request.headers.authorization === "Bearer refused-key") {
            return json(403, { error: "forbidden" });
        }

        if (request.headers.authorization !== `Bearer ${TOKEN}`) {
            return json(
                401,
                { error: "unauthorized" },
                {
                    "www-authenticate": `Bearer resource_metadata="${mockBase}/.well-known/oauth-protected-resource/mcp"`,
                },
            );
        }

        if (request.method !== "POST") {
            response.writeHead(405);
            response.end();

            return;
        }

        const message = JSON.parse(text) as { id?: number; method: string };

        if (message.id === undefined) {
            response.writeHead(202);
            response.end();

            return;
        }

        const result =
            message.method === "initialize"
                ? {
                      protocolVersion: "2025-06-18",
                      capabilities: { tools: {} },
                      serverInfo: { name: "mock", version: "1" },
                  }
                : message.method === "tools/list"
                  ? {
                        tools: [
                            {
                                name: "search",
                                description: "Search papers",
                                inputSchema: {
                                    type: "object",
                                    properties: { q: { type: "string" } },
                                },
                                annotations: { readOnlyHint: true },
                            },
                        ],
                    }
                  : { content: [{ type: "text", text: "found 3 papers" }] };

        return json(200, { jsonrpc: "2.0", id: message.id, result });
    });
}

before(async () => {
    mock = createServer(mockServer);
    await new Promise<void>((resolve) => mock.listen(0, "127.0.0.1", resolve));
    mockBase = `http://127.0.0.1:${(mock.address() as { port: number }).port}`;
    process.env.PI_TALARIA_ZOTERO_API = mockBase;
    app = await openApp(scriptedModel());
    server = createServer(
        createHandler({ app, listen: { host: "127.0.0.1", port: 0 }, restart: () => {} }),
    );
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
    server?.closeAllConnections();
    server?.close();
    mock?.closeAllConnections();
    mock?.close();
    await app?.close();
    cleanUp();
});

async function call(path: string, body?: unknown, method?: string) {
    const response = await fetch(`${base}/api/${path}`, {
        method: method ?? (body === undefined ? "GET" : "POST"),
        headers: {
            authorization: `Bearer ${app.config.ownerToken}`,
            "x-pocket": "1",
            ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

    return { status: response.status, data: (await response.json()) as Record<string, any> };
}

const servers = async () => (await call("x/mcp/servers")).data.servers as Record<string, any>[];
const loaded = () => app.loader.list().find((module) => module.file === "mcp.ts");

test("both modules are built in and on, and the Plugins page has a place after Scheduled", async () => {
    const modules = (await call("extensions")).data.modules as Record<string, any>[];
    const mcp = modules.find((module) => module.file === "mcp.ts");
    const plugins = modules.find((module) => module.file === "plugins.ts");

    assert.equal(mcp?.enabled, true);
    assert.equal(mcp?.source, "built-in");
    assert.equal(plugins?.enabled, true);
    assert.equal(plugins?.web?.client, "owner");
    assert.match(
        readFileSync(
            join(import.meta.dirname, "../src/server/extensions/plugins/index.js"),
            "utf8",
        ),
        /last: true/,
    );
    assert.deepEqual(await servers(), []);
});

test("the redirect URI is the app's own address, on https or localhost only", () => {
    assert.equal(
        callbackUrl("https://box.example.ts.net"),
        "https://box.example.ts.net/?mcp-sign-in=1",
    );
    assert.equal(callbackUrl("http://localhost:8899/s/3"), "http://localhost:8899/?mcp-sign-in=1");
    assert.throws(() => callbackUrl("http://box.example"), /https/);
    assert.throws(() => callbackUrl("not a url"), /address/);
});

test("the servers setting: bad exposures are refused, the rest kept; a command is a local program", () => {
    const problems: string[] = [];
    const parsed = parseServers(
        JSON.stringify({
            mcpServers: {
                a: { url: "https://a.example/mcp" },
                b: { command: "npx" },
                c: { url: "https://c.example/mcp", exposure: "sometimes" },
            },
        }),
        problems,
    );

    assert.deepEqual(
        parsed.map((each) => [each.name, each.exposure]),
        [
            ["a", "deferred"],
            ["b", "deferred"],
        ],
    );
    assert.deepEqual(parsed[1]!.local, { command: "npx" });
    assert.equal(parsed[1]!.url, "");
    assert.equal(problems.length, 1);
});

test("a server that needs OAuth: not signed in, then signed in through the app's address, its tools Pi's", async () => {
    const saved = await call(
        "extension-settings/mcp",
        {
            servers: JSON.stringify({
                mcpServers: { mock: { url: `${mockBase}/mcp`, exposure: "direct" } },
            }),
        },
        "PUT",
    );

    assert.equal(saved.status, 200);
    await until(async () => (await servers()).some((each) => each.name === "mock"), "the server");

    let [mock] = await servers();

    assert.equal(mock!.state, "signed-out");
    assert.equal(mock!.auth, "oauth");
    assert.equal(mock!.signedIn, false);

    // Sign-in only from an https (or localhost) app.
    const refused = await call("x/mcp/servers/mock/sign-in", { origin: "http://box.example" });

    assert.equal(refused.status, 400);

    const started = await call("x/mcp/servers/mock/sign-in", { origin: "http://localhost:4000" });

    assert.equal(started.status, 200, JSON.stringify(started.data));
    assert.equal(started.data.kind, "redirect");

    const authorize = new URL(started.data.authorizationUrl);

    assert.equal(authorize.origin + authorize.pathname, `${mockBase}/authorize`);
    assert.equal(
        authorize.searchParams.get("redirect_uri"),
        "http://localhost:4000/?mcp-sign-in=1",
    );
    assert.equal((await servers())[0]!.signingIn, true);

    // The module loads again before the browser comes back (a settings change, an edit): the sign-in still waits.
    const before = loaded();

    await app.reloadExtension("mcp.ts");
    assert.notEqual(loaded(), before);

    const back = new URL("http://localhost:4000/");

    back.searchParams.set("mcp-sign-in", "1");
    back.searchParams.set("code", "bad-code");
    back.searchParams.set("state", authorize.searchParams.get("state")!);

    const wrong = await call("x/mcp/sign-in/complete", { url: String(back) });

    assert.equal(wrong.status, 400);
    assert.match(wrong.data.error, /failed/);

    // A failed exchange ends that sign-in: start again, and come back with the right code.
    const again = await call("x/mcp/servers/mock/sign-in", { origin: "http://localhost:4000" });
    const state = new URL(again.data.authorizationUrl).searchParams.get("state")!;

    back.searchParams.set("code", "good-code");
    back.searchParams.set("state", state);

    const done = await call("x/mcp/sign-in/complete", { url: String(back) });

    assert.equal(done.status, 200, JSON.stringify(done.data));
    assert.deepEqual(done.data, { server: "mock", tools: 1 });

    // The module loads again with the tool list: the server is connected, and its tool is Pi's.
    await until(async () => (await servers())[0]?.state === "connected", "the new tool list");
    [mock] = await servers();
    assert.equal(mock!.signedIn, true);
    assert.equal(mock!.signingIn, false);
    assert.deepEqual(
        mock!.tools.map((tool: Record<string, unknown>) => [tool.name, tool.readOnly, tool.piName]),
        [["search", true, "mcp__mock__search"]],
    );
    assert.ok(loaded()!.extensions.some((each) => each.tools.includes("mcp__mock__search")));
    assert.ok(existsSync(join(app.dataDir, "x.mcp", "oauth-mock.json")));

    // An old address does not sign in twice.
    const stale = await call("x/mcp/sign-in/complete", { url: String(back) });

    assert.equal(stale.status, 409);

    // Signing out forgets the tokens.
    assert.equal((await call("x/mcp/servers/mock/sign-out", {})).status, 200);
    assert.ok(!existsSync(join(app.dataDir, "x.mcp", "oauth-mock.json")));
    await until(async () => (await servers())[0]?.signedIn === false, "signed out");
});

test("a server that refuses an API key with 403 says to sign in instead", async () => {
    const saved = await call(
        "extension-settings/mcp",
        {
            servers: JSON.stringify({
                mcpServers: {
                    keyed: {
                        url: `${mockBase}/mcp`,
                        headers: { Authorization: "Bearer refused-key" },
                    },
                },
            }),
        },
        "PUT",
    );

    assert.equal(saved.status, 200);
    await until(
        async () => (await servers()).find((each) => each.name === "keyed")?.state === "error",
        "the refused server",
    );

    const keyed = (await servers()).find((each) => each.name === "keyed")!;

    assert.notEqual(keyed.auth, "oauth");
    assert.match(keyed.detail, /refused the API key \(403\)/);
    assert.match(keyed.detail, /Sign in instead/);
});

/** A local MCP program on stdio: its one tool's name and description say what it saw in its environment. */
const LOCAL_SERVER = `
const lines = require("node:readline").createInterface({ input: process.stdin });
const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\\n");
lines.on("line", (line) => {
    const message = JSON.parse(line);
    if (message.id === undefined) return;
    if (message.method === "initialize") {
        return send({ id: message.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "local", version: "1" } } });
    }
    if (message.method === "tools/list") {
        const seen = [process.env.LIBRARY_ID, process.env.API_KEY === "local-secret-key" ? "key" : "no-key", process.env.PI_TALARIA_TEST_LEAK ?? "clean"];
        return send({ id: message.id, result: { tools: [{ name: "lookup", description: seen.join(" "), inputSchema: { type: "object" } }] } });
    }
    send({ id: message.id, result: { content: [{ type: "text", text: "found it" }] } });
});
`;

test("a local program: started with its env and a secret key, nothing else of the app's", async () => {
    process.env.PI_TALARIA_TEST_LEAK = "leaked";

    try {
        const saved = await call(
            "extension-settings/mcp",
            {
                key1: "local-secret-key",
                servers: JSON.stringify({
                    mcpServers: {
                        local: {
                            command: process.execPath,
                            args: ["-e", LOCAL_SERVER],
                            env: { LIBRARY_ID: "12345", API_KEY: "${key1}" },
                        },
                        missing: { command: "pi-talaria-no-such-program" },
                    },
                }),
            },
            "PUT",
        );

        assert.equal(saved.status, 200);
        await until(
            async () =>
                (await servers()).find((each) => each.name === "local")?.state === "connected",
            "the local program",
        );

        const all = await servers();
        const local = all.find((each) => each.name === "local")!;

        assert.equal(local.auth, "local");
        assert.equal(local.local, true);
        assert.match(local.url, /^\S*node\S* -e /);
        assert.equal(local.tools[0].name, "lookup");
        assert.equal(local.tools[0].description, "12345 key clean");

        const missing = all.find((each) => each.name === "missing")!;

        assert.equal(missing.state, "error");
        assert.match(missing.detail, /pi-talaria-no-such-program is not installed/);
    } finally {
        delete process.env.PI_TALARIA_TEST_LEAK;
    }
});

test("a Zotero API key tells its own library ID", async () => {
    const found = await call("x/plugins/zotero-key", { key: "goodzoterokey1" });

    assert.equal(found.status, 200);
    assert.deepEqual(found.data, { id: "4242", username: "reader" });

    const unknown = await call("x/plugins/zotero-key", { key: "unknownkey99" });

    assert.equal(unknown.status, 400);
    assert.match(unknown.data.error, /does not know this API key/);
    assert.equal((await call("x/plugins/zotero-key", { key: "../bad" })).status, 400);
});

test("skills: the page lists them and adds one in Pi's skills folder", async () => {
    const empty = await call("x/plugins/skills");

    assert.equal(empty.status, 200);

    const text =
        "---\nname: tidy-notes\ndescription: Tidy a folder of notes.\n---\n\n# Tidy notes\n";
    const bad = await call("x/plugins/skills", { name: "Bad Name", text });

    assert.equal(bad.status, 400);

    const added = await call("x/plugins/skills", { name: "tidy-notes", text });

    assert.equal(added.status, 200, JSON.stringify(added.data));
    assert.ok(
        (added.data.skills as Record<string, unknown>[]).some(
            (skill) => skill.name === "tidy-notes" && skill.source === "Pi",
        ),
    );

    const shown = await call("x/plugins/skills/tidy-notes");

    assert.match(shown.data.text, /# Tidy notes/);
    assert.equal((await call("x/plugins/skills", { name: "tidy-notes", text })).status, 409);
});
