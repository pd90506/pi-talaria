// Turn notes (`host.annotateTurns`) in a real browser: they are for Pi, so the transcript hides them until Appearance's
// Show notes for Pi is on, and the model reads them either way.
import {
    type App,
    cleanUp,
    modelTexts,
    newSession,
    openApp,
    root,
    say,
    scriptedModel,
    until,
} from "./helpers.ts";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Browsers } from "../src/server/browser.ts";
import { findBrowser } from "../src/server/browser/discovery.ts";
import type { BrowserPage } from "../src/server/browser/page.ts";
import { createHandler } from "../src/server/http.ts";

const real = {
    skip: findBrowser() === undefined ? "no Chromium-based browser on this machine" : false,
} as const;
let app: App;
let server: Server;
let browsers: Browsers;
let page: BrowserPage;
let base = "";

const inPage = async <T>(script: string): Promise<T> =>
    JSON.parse(await page.evaluate(script)) as T;

before(async () => {
    if (real.skip) {
        return;
    }

    app = await openApp(scriptedModel());
    server = createServer(
        createHandler({ app, listen: { host: "127.0.0.1", port: 0 }, restart: () => {} }),
    );
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    browsers = new Browsers({
        dataDir: mkdtempSync(join(root, "turn-notes-ui-")),
        load: async () => undefined,
        save: () => {},
    });
    page = await browsers.open(1);
    await page.navigate(`${base}/login?token=${encodeURIComponent(app.config.ownerToken)}`);
});

after(async () => {
    await browsers?.closeAll({ final: true });
    server?.closeAllConnections();
    server?.close();
    await app?.close();
    cleanUp();
});

test(
    "a note for Pi stays out of the transcript until Show notes for Pi is on, and Pi reads it either way",
    real,
    async () => {
        const stop = app.turnNotes.add("x.state", () => "the project's state for Pi");

        try {
            const id = await newSession(app);

            await say(app, id, "hello there");
            assert.ok((await modelTexts(app, id)).some((text) => text.includes("project's state")));

            await page.navigate(`${base}/s/${id}`);
            await until(async () => (await inPage<string>(TEXT)) !== "", "the message", 20_000);
            await until(
                async () => (await inPage<string>(REPLY)).includes("echo"),
                "the reply",
                20_000,
            );
            assert.equal(await inPage<number>(NOTES), 0);

            await page.evaluate(
                `(await import("/theme.js")).setPrefs({ showTurnNotes: true }); return "null";`,
            );
            await until(async () => (await inPage<number>(NOTES)) === 1, "the note", 20_000);
            assert.match(await inPage<string>(NOTE_TEXT), /Note for Pi from x\.state/);

            await page.evaluate(
                `(await import("/theme.js")).setPrefs({ showTurnNotes: false }); return "null";`,
            );
            await until(async () => (await inPage<number>(NOTES)) === 0, "no note", 20_000);
        } finally {
            stop();
        }
    },
);

/** The first message's text, once it shows. */
const TEXT = `return JSON.stringify(document.querySelector(".user-text")?.textContent ?? "")`;
/** The transcript's text, to see Pi's reply. */
const REPLY = `return JSON.stringify(document.querySelector("main")?.textContent ?? document.body.textContent)`;
/** How many notes for Pi show. */
const NOTES = `return JSON.stringify(document.querySelectorAll(".turn-note").length)`;
/** The first note's text. */
const NOTE_TEXT = `return JSON.stringify(document.querySelector(".turn-note")?.textContent ?? "")`;
