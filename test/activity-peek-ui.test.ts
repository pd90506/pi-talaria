// A group of steps opens at its newest 3 steps, kept at the newest; the toggle at its foot shows 12, which scroll by hand
// and follow the newest only from their foot, and Show less goes back to 3. Its line folds it, or opens it at 3.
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
const STEPS = 20;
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

const head = `document.querySelector('[data-part="activity"] .activity-head').click(); return "null";`;
const toggle = `document.querySelector('[data-part="timeline-more"]').click(); return "null";`;
const toggleText = `return JSON.stringify(document.querySelector('[data-part="timeline-more"]')?.textContent.trim() ?? null)`;
const state = (want: string | null) =>
    see(
        `return JSON.stringify((document.querySelector('[data-part="timeline-window"]')?.dataset.state ?? null) === ${JSON.stringify(want)})`,
        `the group ${want ?? "folded"}`,
    );
// Smooth scrolling and measuring settle.
const settle = () => new Promise((resolve) => setTimeout(resolve, 600));

test(
    "a group opens at 3 steps; its foot's toggle goes to 12 and back; its line folds it or opens it at 3",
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
        await settle();

        // By default: open at 3, at the newest, with Show more at its foot.
        const peek = await inPage<Box>(box);

        assert.equal(peek.open, true);
        assert.equal(peek.state, "peek");
        assert.equal(peek.cut, true, "older steps fade out above");
        assert.equal(peek.steps, STEPS);
        assert.equal(peek.seen, 3, "three steps show");
        assert.equal(peek.atFoot, true, "kept at the newest");
        assert.equal(await inPage<string>(toggleText), `Show more · ${STEPS - 3} earlier steps`);
        await shot("peek");

        // Show more: 12, at the newest; Show less at its foot.
        await inPage(toggle);
        await state("tall");
        await settle();

        const tall = await inPage<Box>(box);

        assert.equal(tall.seen, 12, "twelve steps show");
        assert.equal(tall.atFoot, true, "at the newest");
        assert.equal(await inPage<string>(toggleText), "Show less");
        await shot("tall");

        // Scrolled up by hand, it stays where it was when the timeline is measured again.
        await inPage(
            `document.querySelector('[data-part="timeline-window"]').scrollTop = 0; return "null";`,
        );
        await settle();
        await page.setViewport({ ...VIEWPORTS.desktop, width: VIEWPORTS.desktop.width - 120 });
        await settle();
        assert.equal(
            await inPage<number>(
                `return JSON.stringify(document.querySelector('[data-part="timeline-window"]').scrollTop)`,
            ),
            0,
            "scrolled up by hand, it does not jump to the newest",
        );
        await page.setViewport(VIEWPORTS.desktop);

        // Show less: back to 3, at the newest.
        await inPage(toggle);
        await state("peek");
        await settle();
        assert.equal((await inPage<Box>(box)).seen, 3);

        // Its line folds it, from 3 or from 12; folded, it opens at 3, never at 12.
        await inPage(head);
        await state(null);
        await inPage(head);
        await state("peek");
        await inPage(toggle);
        await state("tall");
        await inPage(head);
        await state(null);
        await inPage(head);
        await state("peek");
        await settle();
        assert.equal((await inPage<Box>(box)).seen, 3);
    },
);
