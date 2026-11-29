// A dev instance's projects (`talaria-pip.ts`): it works on its own copy of the pip folder. The copied data names the
// real project folders; Project settings' Save and memory writes there still land in the copy, never in the real files.
import { cleanUp, openApp, root, scriptedModel, work } from "./helpers.ts";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { after, test } from "node:test";
import { createHandler } from "../src/server/http.ts";
import { inPipCopy, ownPipCopy } from "../src/server/talaria-pip.ts";

const real = join(root, "pip-real");
const copy = join(root, "dev", "data", "pip");

after(() => {
    delete process.env.PI_TALARIA_PIP_DIR;
    delete process.env.PI_TALARIA_PIP_FROM;
    cleanUp();
});

/** Open the app on `data` over HTTP; a call to Projects' routes as the owner, and a close. */
async function serve(data: string) {
    const app = await openApp(scriptedModel(), data);
    const server: Server = createServer(
        createHandler({ app, listen: { host: "127.0.0.1", port: 0 }, restart: () => {} }),
    );

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    const call = async (path: string, body?: unknown) => {
        const response = await fetch(`${base}/api/x/talaria-projects/${path}`, {
            method: body === undefined ? "GET" : "POST",
            headers: {
                authorization: `Bearer ${app.config.ownerToken}`,
                "x-pocket": "1",
                ...(body === undefined ? {} : { "content-type": "application/json" }),
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });

        return { status: response.status, data: (await response.json()) as Record<string, any> };
    };

    const close = async () => {
        server.closeAllConnections();
        server.close();
        await app.close();
    };

    return { call, close };
}

test("a path in the real pip folder is the copy's in a dev instance; others stay", () => {
    process.env.PI_TALARIA_PIP_DIR = copy;
    process.env.PI_TALARIA_PIP_FROM = real;

    try {
        assert.equal(inPipCopy(join(real, "projects", "a")), join(copy, "projects", "a"));
        assert.equal(inPipCopy(real), copy);
        assert.equal(inPipCopy(join(root, "pip-real-not")), join(root, "pip-real-not"));
        assert.equal(inPipCopy(work), work);
        delete process.env.PI_TALARIA_PIP_FROM;
        assert.equal(inPipCopy(join(real, "projects", "a")), join(real, "projects", "a"));
    } finally {
        delete process.env.PI_TALARIA_PIP_DIR;
        delete process.env.PI_TALARIA_PIP_FROM;
    }
});

test("a sandbox started without a pip copy makes its own, once, and keeps one it has", () => {
    const pip = join(root, "own-pip");
    const data = join(root, "own-data");

    mkdirSync(join(pip, "projects", "x"), { recursive: true });
    writeFileSync(join(pip, "projects", "x", "project.json"), "{}");
    process.env.PI_TALARIA_PIP_DIR = pip;
    delete process.env.PI_TALARIA_PIP_FROM;

    try {
        assert.equal(ownPipCopy(data), join(data, "pip"));
        assert.equal(process.env.PI_TALARIA_PIP_DIR, join(data, "pip"));
        assert.equal(process.env.PI_TALARIA_PIP_FROM, pip);
        assert.ok(existsSync(join(data, "pip", "projects", "x", "project.json")));
        // Already its own: nothing changes.
        assert.equal(ownPipCopy(data), join(data, "pip"));
        assert.equal(process.env.PI_TALARIA_PIP_FROM, pip);
    } finally {
        delete process.env.PI_TALARIA_PIP_DIR;
        delete process.env.PI_TALARIA_PIP_FROM;
    }
});

test("Save in a dev instance's Project settings changes its copy of project.json, not the real one", async () => {
    mkdirSync(work, { recursive: true });
    const realData = join(root, "real-data");
    const devData = join(root, "dev", "data");

    // The real server makes a project in the real pip folder.
    process.env.PI_TALARIA_PIP_DIR = real;
    const first = await serve(realData);
    const made = await first.call("projects", { name: "My App", folders: [work] });

    await first.close();
    assert.equal(made.status, 200);
    const realFile = join(real, "projects", "my-app", "project.json");
    const before = readFileSync(realFile, "utf8");

    // A dev instance: a copy of the data and of the pip folder, as `dev-instances.ts` makes them.
    cpSync(realData, devData, { recursive: true });
    cpSync(real, copy, { recursive: true });
    process.env.PI_TALARIA_PIP_DIR = copy;
    process.env.PI_TALARIA_PIP_FROM = real;
    const dev = await serve(devData);

    try {
        const listed = await dev.call("projects");

        assert.equal(listed.data.root, copy);
        assert.equal(listed.data.projects[0].folder, join(copy, "projects", "my-app"));

        const saved = await dev.call("projects/my-app/models", {
            threads: { model: "faux/faux-2" },
        });

        assert.equal(saved.status, 200);
        // The real file is as it was; the copy has the change.
        assert.equal(readFileSync(realFile, "utf8"), before);
        assert.deepEqual(
            JSON.parse(readFileSync(join(copy, "projects", "my-app", "project.json"), "utf8"))
                .models,
            { threads: { model: "faux/faux-2" } },
        );

        // Memory written there lands in the copy too.
        const wrote = await dev.call("memory/my-app/MEMORY.md", {
            text: "Tried in a dev instance.",
            version: "new",
        });

        assert.equal(wrote.status, 200, JSON.stringify(wrote.data));
        assert.match(
            readFileSync(join(copy, "projects", "my-app", "memory", "MEMORY.md"), "utf8"),
            /Tried in a dev instance/,
        );
        assert.throws(() => readFileSync(join(real, "projects", "my-app", "memory", "MEMORY.md")));
    } finally {
        await dev.close();
    }
});
