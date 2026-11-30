/** Settings > Account: the owner names themselves, and the server says how it knows a browser is them. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { type App, cleanUp, openApp, scriptedModel } from "./helpers.ts";
import { fauxAssistantMessage, fauxText } from "@earendil-works/pi-ai";

let app: App;

before(async () => {
    app = await openApp(scriptedModel(() => fauxAssistantMessage([fauxText("ok")])));
});

after(async () => {
    await app?.close();
    cleanUp();
});

test("the owner renames themselves, everyone sees it, and /api/me says how they were recognized", async () => {
    const previous = process.env.PI_TALARIA_TAILSCALE_LOGIN;

    process.env.PI_TALARIA_TAILSCALE_LOGIN = "Ada@GitHub";
    const { createHandler } = await import("../src/server/http.ts");
    const server = createServer(
        createHandler({ app, listen: { host: "127.0.0.1", port: 0 }, restart: () => {} }),
    );

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const key = { cookie: `pocket_auth=${app.config.ownerToken}` };
    const tailnet = { "tailscale-user-login": "ada@github" };
    const guest = app.config.addUser("Gus", "guest");
    const rename = (headers: Record<string, string>, name: unknown) =>
        fetch(`${base}/api/me`, {
            method: "PATCH",
            headers: { ...headers, "x-pocket": "1", "content-type": "application/json" },
            body: JSON.stringify({ name }),
        });
    const me = async (headers: Record<string, string>) =>
        (await (await fetch(`${base}/api/me`, { headers })).json()) as {
            user: { name: string; role: string };
            users: { name: string; role: string }[];
            recognizedBy: { by: string; login?: string };
        };

    try {
        assert.deepEqual((await me(key)).recognizedBy, { by: "key" });
        assert.deepEqual((await me(tailnet)).recognizedBy, {
            by: "tailscale",
            login: "ada@github",
        });

        // One line, its spaces tidied.
        const renamed = await rename(tailnet, "  Ada \n Byron  ");

        assert.equal(renamed.status, 200);
        assert.equal(((await renamed.json()) as { user: { name: string } }).user.name, "Ada Byron");

        const after = await me(key);

        assert.equal(after.user.name, "Ada Byron");
        assert.equal(after.users.find((each) => each.role === "owner")?.name, "Ada Byron");
        assert.equal(
            app.config.users.find((each) => each.role === "owner")?.name,
            "Ada Byron",
            "and it is kept",
        );

        // Empty, too long, or not the owner: refused, and the name stays.
        assert.equal((await rename(key, "   ")).status, 400);
        assert.equal((await rename(key, "x".repeat(61))).status, 400);
        assert.equal((await rename(key, "中".repeat(60))).status, 200);
        assert.equal((await rename(key, "Ada Byron")).status, 200);
        assert.equal(
            (await rename({ authorization: `Bearer ${guest.token}` }, "Boss")).status,
            403,
        );
        assert.equal((await me(key)).user.name, "Ada Byron");
    } finally {
        app.config.removeUser(guest.user.id);

        if (previous === undefined) {
            delete process.env.PI_TALARIA_TAILSCALE_LOGIN;
        } else {
            process.env.PI_TALARIA_TAILSCALE_LOGIN = previous;
        }

        server.closeAllConnections();
        server.close();
    }
});
