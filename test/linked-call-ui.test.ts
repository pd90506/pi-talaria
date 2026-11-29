// Where Pi starts a linked session, the transcript shows a card of that session in that place (`LinkedCall` in
// web/linked-sessions.js): what the call did, the session's name, its status, and Open. The top bar has one button for
// the sessions this one started, with their count, which opens a sheet that lists them; no list sits atop the transcript.
import {
    type App,
    cleanUp,
    lastText,
    newSession,
    offerSubagents,
    openApp,
    owner,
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
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";
import { Browsers } from "../src/server/browser.ts";
import { findBrowser } from "../src/server/browser/discovery.ts";
import type { BrowserPage } from "../src/server/browser/page.ts";
import { VIEWPORTS } from "../src/server/browser/viewport.ts";
import { createHandler } from "../src/server/http.ts";

const chromium = findBrowser();
const real = {
    skip: chromium === undefined ? "no Chromium-based browser on this machine" : false,
} as const;

let app: App;
let server: Server;
let browsers: Browsers;
let page: BrowserPage;
let base = "";

async function inPage<T>(script: string): Promise<T> {
    return JSON.parse(await page.evaluate(script)) as T;
}

const see = (script: string, what: string, timeoutMs = 10_000) =>
    until(async () => (await inPage<boolean>(script)) === true, what, timeoutMs);

before(async () => {
    if (chromium === undefined) {
        return;
    }

    app = await openApp(
        scriptedModel((request) => {
            const { text, role } = lastText(request as never);

            if (role === "user" && text.includes("START_A_TEAM")) {
                return fauxAssistantMessage(
                    [
                        fauxToolCall("team", {
                            action: "start",
                            title: "Count the files",
                            message: "Count the files.",
                        }),
                    ],
                    { stopReason: "toolUse" },
                );
            }

            return fauxAssistantMessage([fauxText("Done.")]);
        }),
    );
    offerSubagents(app);
    await app.setExtensionEnabled(owner(app), "agent-teams.ts", true);
    server = createServer(
        createHandler({ app, listen: { host: "127.0.0.1", port: 0 }, restart: () => {} }),
    );
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    browsers = new Browsers({
        dataDir: mkdtempSync(join(root, "linked-call-ui-")),
        load: async () => undefined,
        save: () => {},
    });
    page = await browsers.open(1);
    await page.navigate(`${base}/login?token=${encodeURIComponent(app.config.ownerToken)}`);
    await see(
        `return JSON.stringify((await import("/store.js")).store.state.me?.role === "owner")`,
        "signed in",
    );
});

after(async () => {
    await browsers?.closeAll({ final: true });
    server?.closeAllConnections();
    server?.close();
    await app?.close();
    cleanUp();
});

test(
    "a call that starts a linked session is a card of it, and the top bar lists them",
    real,
    async () => {
        const source = await newSession(app);

        await say(app, source, "START_A_TEAM");
        const started = app.sessions().find((session) => session.linkedFrom?.id === Number(source));

        assert.ok(started, "a linked session");
        await until(() => !app.isBusy(started.id as never), "the linked session's first turn");

        await page.setViewport(VIEWPORTS.mobile);
        await page.navigate(`${base}/s/${source}`);
        await see(
            `return JSON.stringify(document.querySelector(".linked-call .linked-name")?.textContent.trim() === "Count the files")`,
            "the card with the session's name",
        );

        const card = await inPage<{
            kicker: string;
            status: string;
            tone: string;
            step: boolean;
            group: number;
            top: boolean;
        }>(`
        const card = document.querySelector(".linked-call");
        return JSON.stringify({
            kicker: card.querySelector(".linked-tag").textContent,
            status: card.querySelector(".session-status").textContent.trim(),
            tone: card.querySelector(".session-status").dataset.tone,
            step: card.querySelector(".linked-call-step .step") !== null,
            group: document.querySelectorAll(".group").length,
            top: document.querySelector(".linked-sessions") !== null,
        });
    `);

        assert.equal(card.kicker, "Started session");
        assert.equal(card.status, "idle");
        assert.equal(card.tone, "quiet");
        // The call's own line is under the card, and not in a group of calls.
        assert.equal(card.step, true);
        assert.equal(card.group, 0);
        assert.equal(card.top, false);

        // The top bar's button counts the sessions, and lists them in a sheet.
        await see(
            `return JSON.stringify(document.querySelector(".linked-button .badge")?.textContent === "1")`,
            "the top bar's button",
        );
        await page.click({ selector: ".linked-button" });
        await see(
            `return JSON.stringify(document.querySelector(".linked-row .linked-row-name")?.textContent === "Count the files")`,
            "the sheet's row",
        );
        // The sheet slides in: a tap lands once it stands still.
        await see(
            `return JSON.stringify(document.getAnimations().every((each) => each.effect?.getComputedTiming().endTime === Infinity || each.playState !== "running"))`,
            "the sheet still",
        );
        await page.click({ selector: ".linked-row" });
        await see(
            `return JSON.stringify(location.pathname === "/s/${String(started.id)}")`,
            "the linked session",
        );

        // Open on the card goes there too.
        await page.navigate(`${base}/s/${source}`);
        await see(
            `return JSON.stringify(document.querySelector(".linked-call .linked-open") !== null)`,
            "Open",
        );
        await page.click({ selector: ".linked-call .linked-open" });
        await see(
            `return JSON.stringify(location.pathname === "/s/${String(started.id)}")`,
            "the linked session from Open",
        );

        // A tap on the card's head, beside Open, does what Open does.
        await page.navigate(`${base}/s/${source}`);
        await see(
            `return JSON.stringify(document.querySelector(".linked-call .linked-head.tappable .linked-name") !== null)`,
            "the card's head",
        );
        await page.click({ selector: ".linked-call .linked-head .linked-name" });
        await see(
            `return JSON.stringify(location.pathname === "/s/${String(started.id)}")`,
            "the linked session from the card's head",
        );
    },
);
