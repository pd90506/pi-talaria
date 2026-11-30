// A group of steps that opens by itself peeks: only its newest three steps show, the timeline kept at the newest; a
// click on its line shows it whole, in a box that scrolls past a height.
import {
    type App,
    cleanUp,
    lastText,
    newSession,
    openApp,
    owner,
    root,
    scriptedModel,
    until,
    work,
} from "./helpers.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { FauxResponseStep } from "@earendil-works/pi-ai";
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
const STEPS = 12;
const notes = join(work, "notes.txt");

// Reads the file STEPS times, one call a turn, then answers.
const route: FauxResponseStep = (request) => {
    const messages = (request as { messages: { role: string }[] }).messages;
    const done = messages.filter((message) => message.role === "toolResult").length;

    lastText(request as never);

    if (done < STEPS) {
        return fauxAssistantMessage([fauxToolCall("read", { path: notes })], {
            stopReason: "toolUse",
        });
    }

    return fauxAssistantMessage([fauxText("all read")]);
};

let app: App;
let server: Server;
let browsers: Browsers;
let page: BrowserPage;
let base = "";

async function inPage<T>(script: string): Promise<T> {
    return JSON.parse(await page.evaluate(script)) as T;
}

// PEEK_SHOTS=<folder> saves what the test sees, for a person to look at.
async function shot(name: string) {
    const folder = process.env.PEEK_SHOTS;

    if (folder) {
        await inPage(
            `document.querySelector('[data-part="activity"]').scrollIntoView({ block: "center" }); return "null";`,
        );
        await new Promise((resolve) => setTimeout(resolve, 800));
        writeFileSync(
            join(folder, `${name}.jpg`),
            Buffer.from((await page.screenshot()).data, "base64"),
        );
    }
}

const see = (script: string, what: string, timeoutMs = 10_000) =>
    until(async () => (await inPage<boolean>(script)) === true, what, timeoutMs);

before(async () => {
    if (chromium === undefined) {
        return;
    }

    mkdirSync(work, { recursive: true });
    writeFileSync(notes, "a note\n");
    app = await openApp(scriptedModel(route));
    server = createServer(
        createHandler({ app, listen: { host: "127.0.0.1", port: 0 }, restart: () => {} }),
    );
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    browsers = new Browsers({
        dataDir: mkdtempSync(join(root, "activity-peek-ui-")),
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

type Box = {
    open: boolean;
    state: string | null;
    cut: boolean;
    steps: number;
    seen: number;
    atFoot: boolean;
    height: number;
    maxHeight: string;
};

const box = `
    const group = document.querySelector('[data-part="activity"]');
    const window = group?.querySelector('[data-part="timeline-window"]');
    const steps = [...(window?.querySelectorAll(".timeline > .step") ?? [])];
    const top = window?.getBoundingClientRect();
    // Steps whose line shows in the box.
    const seen = steps.filter((step) => {
        const line = step.querySelector(".step-line").getBoundingClientRect();

        return line.top >= top.top - 1 && line.bottom <= top.bottom + 1;
    }).length;

    return JSON.stringify({
        open: group?.classList.contains("open") ?? false,
        state: window?.dataset.state ?? null,
        cut: window?.classList.contains("cut") ?? false,
        steps: steps.length,
        seen,
        atFoot: window ? window.scrollHeight - window.scrollTop - window.clientHeight < 2 : false,
        height: window?.clientHeight ?? 0,
        maxHeight: window ? getComputedStyle(window).maxHeight : "",
    });
`;

test(
    "a group that opened by itself peeks at its newest three steps; a click shows it whole",
    real,
    async () => {
        const id = await newSession(app);

        await page.setViewport(VIEWPORTS.desktop);
        await page.navigate(`${base}/s/${id}`);
        await see(
            `return JSON.stringify(document.querySelector(".composer textarea") !== null)`,
            "the session",
        );
        await app.commands.submit(id, owner(app), { text: "read it", requestId: `peek-${id}` });
        await see(
            `return JSON.stringify(document.body.textContent.includes("all read"))`,
            "Pi's answer",
            30_000,
        );
        await see(
            `return JSON.stringify(document.querySelectorAll('[data-part="tool-call"][data-status=done]').length === ${STEPS})`,
            "every read done",
        );
        // Smooth scrolling settles.
        await new Promise((resolve) => setTimeout(resolve, 600));

        const peeking = await inPage<Box>(box);

        assert.equal(peeking.open, true, "the newest turn's group opens by itself");
        assert.equal(peeking.state, "peek");
        assert.equal(peeking.cut, true, "older steps fade out above");
        assert.equal(peeking.steps, STEPS);
        assert.equal(peeking.seen, 3, "three steps show");
        assert.equal(peeking.atFoot, true, "kept at the newest");
        await shot("peek");

        await inPage(
            `document.querySelector('[data-part="activity"] .activity-head').click(); return "null";`,
        );
        await see(
            `return JSON.stringify(document.querySelector('[data-part="timeline-window"]')?.dataset.state === "whole")`,
            "the group whole",
        );

        const whole = await inPage<Box>(box);

        assert.equal(whole.cut, false);
        assert.ok(whole.seen > 3, `more steps show whole (${whole.seen})`);
        assert.notEqual(whole.maxHeight, "none", "whole, it scrolls past a height");
        assert.ok(whole.height <= 420, `no taller than its cap (${whole.height})`);
        assert.equal(whole.atFoot, true, "opened from peeking, it stays at the newest");
        await shot("whole");

        // A second click folds it.
        await inPage(
            `document.querySelector('[data-part="activity"] .activity-head').click(); return "null";`,
        );
        await see(
            `return JSON.stringify(document.querySelector('[data-part="timeline-window"]') === null)`,
            "the group folded",
        );
    },
);
