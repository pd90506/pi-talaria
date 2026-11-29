// Projects in a real Chromium, at a phone's size: the sidebar's place opens the Projects page of cards, its New project
// sheet makes a project and the app opens the new coordinator, and a card opens its coordinator; then the sidebar, the
// thread cards, and the Threads panel.
import { type App, cleanUp, context, openApp, root, say, scriptedModel, until } from "./helpers.ts";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Browsers } from "../src/server/browser.ts";
import { findBrowser } from "../src/server/browser/discovery.ts";
import type { BrowserPage } from "../src/server/browser/page.ts";
import type { ConversationId } from "@earendil-works/pi-durable";
import { ThreadReports } from "../src/server/extensions/talaria-projects.ts";
import { createHandler } from "../src/server/http.ts";

process.env.PI_TALARIA_PIP_DIR = join(root, "pip");
// Threads' reports reach their quiet coordinator at once: the cards of their threads show there.
process.env.PI_TALARIA_REPORT_BATCH_MS = "100";

const chromium = findBrowser();
const real = {
    skip: chromium === undefined ? "no Chromium-based browser on this machine" : false,
} as const;
const PHONE = { width: 390, height: 844, scale: 1, mobile: true };

let app: App;
let server: Server;
let browsers: Browsers;
let page: BrowserPage;
let base = "";

async function inPage<T>(script: string): Promise<T> {
    return JSON.parse(await page.evaluate(script)) as T;
}

const has = (selector: string) =>
    inPage<boolean>(
        `return JSON.stringify(document.querySelector(${JSON.stringify(selector)}) !== null)`,
    );

before(async () => {
    if (chromium === undefined) {
        return;
    }

    app = await openApp(scriptedModel());
    app.config.lastModel = { provider: "faux", modelId: "faux-1", thinkingLevel: "off" };
    server = createServer(
        createHandler({ app, listen: { host: "127.0.0.1", port: 0 }, restart: () => {} }),
    );
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    browsers = new Browsers({
        dataDir: mkdtempSync(join(root, "projects-ui-")),
        load: async () => undefined,
        save: () => {},
    });
    page = await browsers.open(1);
    await page.setViewport(PHONE);
    await page.navigate(`${base}/login?token=${encodeURIComponent(app.config.ownerToken)}`);
});

after(async () => {
    await browsers?.closeAll({ final: true });
    server?.closeAllConnections();
    server?.close();
    await app?.close();
    cleanUp();
});

/** Open the Projects page from the sidebar's place, from the app's home. */
async function openProjectsPage() {
    await page.navigate(`${base}/`);
    await until(() => has('.nav-ext[title="Projects"]'), "the Projects place in the sidebar");
    await inPage(`document.querySelector('.nav-ext[title="Projects"]').click(); return "null"`);
    await until(() => has(".talaria-projects-bar"), "the Projects page");
}

/** The names on the page's cards, in their order. */
const cardNames = () =>
    inPage<string[]>(
        `return JSON.stringify([...document.querySelectorAll(".talaria-card .talaria-name")].map((each) => each.textContent.trim()))`,
    );

/** Make a project from the page's New project sheet, typing its name as a person does. */
async function makeProject(name: string) {
    await inPage(`document.querySelector(".talaria-projects-new").click(); return "null"`);
    await until(() => has(".talaria-new input"), "the New project sheet");
    await inPage(`
        const input = document.querySelector(".talaria-new input");
        input.value = ${JSON.stringify(name)};
        input.dispatchEvent(new Event("input", { bubbles: true }));
        return "null";
    `);
    await until(
        () =>
            inPage<boolean>(
                `return JSON.stringify(!document.querySelector(".talaria-new button[type=submit]").disabled)`,
            ),
        "the button to be ready",
    );
    await inPage(
        `document.querySelector(".talaria-new button[type=submit]").click(); return "null"`,
    );
}

test(
    "the Projects page's New project sheet makes a project and opens its coordinator",
    real,
    async () => {
        await openProjectsPage();
        // No form under the list any more: New project opens a sheet.
        assert.equal(await has(".talaria-new"), false);
        assert.equal(await has(".talaria-card"), false);

        if (process.env.PI_TALARIA_SHOTS !== undefined) {
            const shot = await page.screenshot({ fullPage: true });

            writeFileSync(join(process.env.PI_TALARIA_SHOTS, "empty.jpg"), shot.data, "base64");
        }

        await makeProject("Phone App");
        await until(
            async () =>
                /\/s\/\d+/.test(await inPage<string>(`return JSON.stringify(location.pathname)`)),
            "the coordinator to open",
        );
        const coordinator = app
            .sessions()
            .find((each) => each.cwd === join(root, "pip", "projects", "phone-app"));

        assert.ok(coordinator, "a coordinator in the project's folder");
        assert.equal(
            await inPage<string>(`return JSON.stringify(location.pathname)`),
            `/s/${coordinator.id}`,
        );
        await until(async () => !(await has(".talaria-new")), "the sheet to close");
    },
);

test(
    "the Projects page shows every project as a card; a tap opens its coordinator",
    real,
    async () => {
        const phone = app
            .sessions()
            .find((each) => each.cwd === join(root, "pip", "projects", "phone-app"))!;
        const lead = phone.id as unknown as ConversationId;

        await say(app, lead, "hello");
        const { session: done } = await app.linkedSessions.start(
            lead,
            { title: "Write the notes", message: "a task" },
            "ui-review",
        );
        const { session: quiet } = await app.linkedSessions.start(
            lead,
            { title: "Count the files", message: "a task" },
            "ui-idle",
        );

        await until(() => !app.isBusy(done) && !app.isBusy(quiet), "the threads to finish");
        await app.harness.commit(async (tx) => {
            (await tx.doc(ThreadReports)).items[String(done)] = {
                status: "review",
                note: "Look over the notes.",
                at: Date.now(),
            };
        }, context);

        // A second project, made from the page too: newest activity first.
        await openProjectsPage();
        await makeProject("Garden Notes");
        await until(
            () =>
                app
                    .sessions()
                    .some((each) => each.cwd === join(root, "pip", "projects", "garden-notes")),
            "the second project",
        );
        const garden = app
            .sessions()
            .find((each) => each.cwd === join(root, "pip", "projects", "garden-notes"))!;

        await openProjectsPage();
        await until(async () => (await cardNames()).length === 2, "both projects as cards");
        assert.deepEqual(await cardNames(), ["Garden Notes", "Phone App"]);
        // A card has a tile with the name's initial, and when it was last active; its threads stay in its Threads panel.
        assert.equal(
            await inPage<string>(
                `return JSON.stringify(document.querySelector('.talaria-card[data-id="phone-app"] .talaria-card-tile').textContent.trim())`,
            ),
            "P",
        );
        assert.match(
            await inPage<string>(
                `return JSON.stringify(document.querySelector('.talaria-card[data-id="phone-app"] .talaria-card-when').textContent.trim())`,
            ),
            /ago|just now/,
        );
        assert.equal(
            await has(".talaria-projects .talaria-row, .talaria-projects .talaria-thread"),
            false,
        );
        // The thread ready for review marks its project's card.
        await until(
            () => has('.talaria-card[data-id="phone-app"] .talaria-ready'),
            "the review mark on the card",
        );

        // Sort by name, and search.
        await inPage(`document.querySelector(".talaria-projects-sort").click(); return "null"`);
        await inPage(
            `[...document.querySelectorAll(".talaria-sort-menu button")].find((each) => each.textContent.includes("Name")).click(); return "null"`,
        );
        await until(
            async () => (await cardNames()).join() === "Garden Notes,Phone App",
            "sorted by name",
        );
        await inPage(`document.querySelector(".talaria-projects-find").click(); return "null"`);
        await until(() => has(".talaria-projects-search input"), "the search box");
        await inPage(`
        const input = document.querySelector(".talaria-projects-search input");
        input.value = "phone";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        return "null";
    `);
        await until(async () => (await cardNames()).join() === "Phone App", "the search's match");
        assert.equal(
            await inPage<boolean>(
                `return JSON.stringify(document.documentElement.scrollWidth <= window.innerWidth)`,
            ),
            true,
            "nothing wider than the phone",
        );

        if (process.env.PI_TALARIA_SHOTS !== undefined) {
            const shot = await page.screenshot({ fullPage: true });

            writeFileSync(join(process.env.PI_TALARIA_SHOTS, "listed.jpg"), shot.data, "base64");
        }

        // The person's own memory (kept by PiP) opens in a sheet from the bar.
        await inPage(`document.querySelector(".talaria-projects-memory").click(); return "null"`);
        await until(
            async () =>
                await inPage<boolean>(
                    `return JSON.stringify(document.querySelector(".talaria-memory-body")?.textContent.includes("No memory files yet.") === true)`,
                ),
            "the person's memory",
        );
        await inPage(
            `document.querySelector(".sheet [aria-label='Close'], .sheet .close")?.click(); return "null"`,
        );

        // A tap on a card opens that project's coordinator.
        await openProjectsPage();
        await until(() => has('.talaria-card[data-id="phone-app"]'), "the card");
        await inPage(
            `document.querySelector('.talaria-card[data-id="phone-app"]').click(); return "null"`,
        );
        await until(
            async () =>
                (await inPage<string>(`return JSON.stringify(location.pathname)`)) ===
                `/s/${phone.id}`,
            "the coordinator to open",
        );
        assert.notEqual(garden.id, phone.id);
    },
);

test(
    "On a desktop, the sidebar lists projects, and a thread leads back to its project",
    real,
    async () => {
        // The project's first session is its coordinator; its threads work in its folder too.
        const coordinator = app
            .sessions()
            .filter((each) => each.cwd === join(root, "pip", "projects", "phone-app"))
            .sort((a, b) => Number(a.id) - Number(b.id))[0]!;
        const thread = app.sessions().find((each) => each.title === "Write the notes")!;

        await page.setViewport({ width: 1280, height: 800, scale: 1, mobile: false });

        try {
            await page.navigate(`${base}/`);
            await until(
                async () =>
                    (
                        await inPage<string[]>(
                            `return JSON.stringify([...document.querySelectorAll(".talaria-nav-row:not(.talaria-nav-pip) .talaria-nav-name")].map((each) => each.textContent))`,
                        )
                    ).includes("Phone App"),
                "the project in the sidebar",
            );
            // The project's sessions stay out of the session list: the sidebar's project leads to them.
            assert.equal(
                await has(
                    `.session-row[data-id="${coordinator.id}"], .session-row[data-id="${thread.id}"]`,
                ),
                false,
            );
            await until(() => has(".talaria-nav .talaria-ready"), "the thread ready for review");
            await inPage(
                `[...document.querySelectorAll(".talaria-nav-row:not(.talaria-nav-pip)")].find((each) => each.textContent.includes("Phone App")).click(); return "null"`,
            );
            await until(
                async () =>
                    (await inPage<string>(`return JSON.stringify(location.pathname)`)) ===
                    `/s/${coordinator.id}`,
                "the coordinator to open",
            );
            await until(
                () => has('.talaria-nav-row[aria-current="true"]'),
                "the project marked open",
            );

            // A thread's top bar names its project, and one tap goes back to it.
            await page.navigate(`${base}/s/${thread.id}`);
            await until(() => has(".topbar .title-lead"), "the thread's project in its top bar");
            await inPage(`document.querySelector(".topbar .title-lead").click(); return "null"`);
            await until(
                async () =>
                    (await inPage<string>(`return JSON.stringify(location.pathname)`)) ===
                    `/s/${coordinator.id}`,
                "back to the coordinator",
            );
        } finally {
            await page.setViewport(PHONE);
        }
    },
);

test(
    "A thread's card in its coordinator opens the thread in the Threads panel, beside it or over it on a phone",
    real,
    async () => {
        const coordinator = app
            .sessions()
            .filter((each) => each.cwd === join(root, "pip", "projects", "phone-app"))
            .sort((a, b) => Number(a.id) - Number(b.id))[0]!;
        const path = () => inPage<string>(`return JSON.stringify(location.pathname)`);
        const shown = () =>
            inPage<string>(
                `return JSON.stringify(document.querySelector(".talaria-thread-view .talaria-thread-name")?.textContent.trim() ?? "")`,
            );

        // The card of a thread's report, by the thread's name; `part` is what to tap on it. With `finger`, a real tap:
        // history takes the panel's back steps only once the page has had one.
        const tap = async (name: string, part: string, finger = false) => {
            const row = await inPage<string>(`
                const card = [...document.querySelectorAll(".linked-message")].find((each) => each.querySelector(".linked-name")?.textContent.trim() === ${JSON.stringify(name)});
                return JSON.stringify(card.closest(".user-row").id);
            `);

            if (finger) {
                await page.click({ selector: `#${row} ${part}` });
            } else {
                await inPage(`document.querySelector("#${row} ${part}").click(); return "null"`);
            }
        };

        const cards = () =>
            until(
                async () =>
                    (
                        await inPage<string[]>(
                            `return JSON.stringify([...document.querySelectorAll(".linked-message .linked-open")].map((each) => each.closest(".linked-message").querySelector(".linked-name").textContent.trim()))`,
                        )
                    ).filter((name) => name === "Write the notes" || name === "Count the files")
                        .length >= 2,
                "the threads' cards",
            );

        await page.setViewport({ width: 1440, height: 900, scale: 1, mobile: false });

        try {
            await page.navigate(`${base}/s/${coordinator.id}`);
            await cards();
            await tap("Write the notes", ".linked-open");
            // The thread opens in the panel beside the coordinator, which stays in the middle.
            await until(
                async () => (await shown()) === "Write the notes",
                "the thread in the panel",
            );
            assert.equal(await path(), `/s/${coordinator.id}`);
            assert.equal(await has(".talaria-thread-view .talaria-thread-frame"), true);

            // Another thread's card takes its place there.
            await tap("Count the files", ".linked-open");
            await until(async () => (await shown()) === "Count the files", "the other thread");
            assert.equal(await path(), `/s/${coordinator.id}`);

            if (process.env.PI_TALARIA_SHOTS !== undefined) {
                await new Promise((resolve) => setTimeout(resolve, 800));
                const shot = await page.screenshot({});

                writeFileSync(
                    join(process.env.PI_TALARIA_SHOTS, "card-beside.jpg"),
                    shot.data,
                    "base64",
                );
            }

            // Closed, the panel opens again on the thread whose card was tapped.
            await inPage(`(await import("/extension-ui.js")).closeExtPanel(); return "null"`);
            await until(async () => !(await has(".talaria-thread-view")), "the panel closed");
            await tap("Write the notes", ".linked-open");
            await until(async () => (await shown()) === "Write the notes", "the panel open again");
            await inPage(`(await import("/extension-ui.js")).closeExtPanel(); return "null"`);
        } finally {
            await page.setViewport(PHONE);
        }

        // On a phone the panel covers the coordinator; back goes to the coordinator, not to the list of threads.
        await page.navigate(`${base}/s/${coordinator.id}`);
        await cards();
        await tap("Write the notes", ".linked-open", true);
        await until(
            async () => (await shown()) === "Write the notes",
            "the thread over the coordinator",
        );
        assert.equal(await path(), `/s/${coordinator.id}`);
        assert.equal(
            await inPage<boolean>(
                `return JSON.stringify(document.querySelector(".ext-panel").getBoundingClientRect().width >= window.innerWidth - 1)`,
            ),
            true,
            "the panel covers the phone's screen",
        );

        if (process.env.PI_TALARIA_SHOTS !== undefined) {
            await new Promise((resolve) => setTimeout(resolve, 800));
            const shot = await page.screenshot({});

            writeFileSync(
                join(process.env.PI_TALARIA_SHOTS, "card-phone.jpg"),
                shot.data,
                "base64",
            );
        }

        await inPage(`history.back(); return "null"`);
        await until(async () => !(await has(".ext-panel")), "back to the coordinator");
        assert.equal(await path(), `/s/${coordinator.id}`);
    },
);

test(
    "The Threads panel lists threads by state, as Claude's does: a mark, a title, a line, and when",
    real,
    async () => {
        const coordinator = app
            .sessions()
            .filter((each) => each.cwd === join(root, "pip", "projects", "phone-app"))
            .sort((a, b) => Number(a.id) - Number(b.id))[0]!;
        const rows = () =>
            inPage<{ group: string; title: string; mark: string; line: string; when: string }[]>(
                `return JSON.stringify([...document.querySelectorAll(".ext-panel .talaria-row")].map((each) => ({
                    group: each.closest(".talaria-section").querySelector(".talaria-section-head").textContent.trim(),
                    title: each.querySelector(".talaria-row-title").textContent.trim(),
                    mark: each.querySelector(".talaria-mark").getAttribute("aria-label"),
                    line: each.querySelector(".talaria-row-line")?.textContent.trim() ?? "",
                    when: each.querySelector(".talaria-row-when").textContent.trim(),
                })))`,
            );

        for (const [viewport, name] of [
            [{ width: 1440, height: 900, scale: 1, mobile: false }, "panel-desktop"],
            [PHONE, "panel-phone"],
        ] as const) {
            await page.setViewport(viewport);
            await page.navigate(`${base}/s/${coordinator.id}`);

            // On a phone the panel does not open by itself: open it, again until it shows (the app may still load).
            await until(async () => {
                if (viewport === PHONE && !(await has(".ext-panel"))) {
                    await inPage(
                        `(await import("/extension-ui.js")).openExtPanel("talaria-projects", "project"); return "null"`,
                    );
                }

                return has(".ext-panel .talaria-row");
            }, `the threads in the panel (${name})`);

            // What waits on the person first, then the quiet ones; the note, else its newest words, under the title.
            const listed = await rows();

            assert.deepEqual(
                listed.map(({ group, title, mark }) => [group, title, mark]),
                [
                    ["Waiting on you · 1", "Write the notes", "ready for review"],
                    ["Idle · 1", "Count the files", "idle"],
                ],
            );
            assert.equal(listed[0]!.line, "Look over the notes.");
            assert.notEqual(listed[1]!.line, "", "the idle thread's newest words");
            assert.match(listed[0]!.when, /^(now|\d+m)$/);
            // The project's summary is not in the panel; its memory is a button at the top, not a row.
            assert.equal(await has(".talaria-panel-summary, .ext-panel .talaria-toggle"), false);
            assert.equal(await has('.talaria-panel-head [aria-label="Project memory"]'), true);
            assert.equal(
                await inPage<boolean>(
                    `return JSON.stringify(document.querySelector(".ext-panel").scrollWidth <= document.querySelector(".ext-panel").clientWidth)`,
                ),
                true,
                "nothing wider than the panel",
            );

            if (process.env.PI_TALARIA_SHOTS !== undefined) {
                await new Promise((resolve) => setTimeout(resolve, 600));
                const shot = await page.screenshot({});

                writeFileSync(
                    join(process.env.PI_TALARIA_SHOTS, `${name}.jpg`),
                    shot.data,
                    "base64",
                );
            }
        }

        try {
            // Search keeps the matches; a folded group opens again.
            await inPage(`
                const input = document.querySelector(".talaria-search input");
                input.value = "count";
                input.dispatchEvent(new Event("input", { bubbles: true }));
                return "null";
            `);
            await until(
                async () => (await rows()).map((each) => each.title).join() === "Count the files",
                "the search's match",
            );
            await inPage(`
                const input = document.querySelector(".talaria-search input");
                input.value = "";
                input.dispatchEvent(new Event("input", { bubbles: true }));
                document.querySelector(".talaria-section-idle .talaria-section-head").click();
                return "null";
            `);
            await until(
                async () => (await rows()).map((each) => each.title).join() === "Write the notes",
                "the Idle group folded",
            );
            await inPage(
                `document.querySelector(".talaria-section-idle .talaria-section-head").click(); return "null"`,
            );
            await until(async () => (await rows()).length === 2, "the Idle group open again");

            // The memory button opens the project's memory in a sheet.
            await inPage(
                `document.querySelector('.talaria-panel-head [aria-label="Project memory"]').click(); return "null"`,
            );
            await until(
                async () =>
                    await inPage<boolean>(
                        `return JSON.stringify(document.querySelector(".talaria-memory-sheet")?.textContent.includes("No memory files yet.") === true)`,
                    ),
                "the project's memory in its sheet",
            );
        } finally {
            await page.navigate(`${base}/`);
        }
    },
);

test(
    "Beside a coordinator, the dock's Threads tab opens a thread there: its conversation, a box to steer it, and Done",
    real,
    async () => {
        const coordinator = app
            .sessions()
            .filter((each) => each.cwd === join(root, "pip", "projects", "phone-app"))
            .sort((a, b) => Number(a.id) - Number(b.id))[0]!;
        const thread = app.sessions().find((each) => each.title === "Write the notes")!;
        const frameHas = (selector: string) =>
            inPage<boolean>(
                `return JSON.stringify(document.querySelector(".talaria-thread-frame")?.contentDocument?.querySelector(${JSON.stringify(selector)}) != null)`,
            );

        await page.setViewport({ width: 1440, height: 900, scale: 1, mobile: false });

        try {
            await page.navigate(`${base}/s/${coordinator.id}`);
            // The coordinator opens with its threads beside it: the dock's first tab, then Files and Changes.
            await until(
                () => has('.dock-head [data-tab="ext:talaria-projects:project"].on'),
                "the Threads tab",
            );
            assert.deepEqual(
                (
                    await inPage<string[]>(
                        `return JSON.stringify([...document.querySelectorAll(".dock-tabs [role=tab]")].map((each) => each.textContent.trim()))`,
                    )
                ).slice(0, 3),
                ["Threads", "Files", "Changes"],
            );
            await until(() => has(".ext-panel .talaria-row"), "the threads in the panel");
            await inPage(
                `[...document.querySelectorAll(".ext-panel .talaria-row")].find((each) => each.textContent.includes("Write the notes")).click(); return "null"`,
            );
            // The thread opens in the panel, and the coordinator stays in the middle.
            await until(
                () => has(".talaria-thread-view .talaria-thread-frame"),
                "the thread's frame",
            );
            assert.equal(
                await inPage<string>(`return JSON.stringify(location.pathname)`),
                `/s/${coordinator.id}`,
            );
            await until(
                () => frameHas(".composer textarea"),
                "the thread's message box in the frame",
            );
            assert.equal(
                await inPage<string>(
                    `return JSON.stringify(document.querySelector(".talaria-thread-frame").contentDocument.querySelector(".composer textarea").placeholder)`,
                ),
                "Steer this thread…",
            );
            assert.equal(await frameHas(".sidebar .side-nav"), false, "no sidebar in the frame");
            assert.equal(await frameHas(".topbar"), false, "no top bar in the frame");

            if (process.env.PI_TALARIA_SHOTS !== undefined) {
                await new Promise((resolve) => setTimeout(resolve, 800));
                const shot = await page.screenshot({});

                writeFileSync(
                    join(process.env.PI_TALARIA_SHOTS, "thread-beside.jpg"),
                    shot.data,
                    "base64",
                );
            }

            // Open in full view is a button in the head, beside Done, and no longer in the ⋯ menu.
            assert.deepEqual(
                await inPage<string[]>(
                    `return JSON.stringify([...document.querySelectorAll(".talaria-thread-head .icon-button")].map((each) => each.getAttribute("aria-label")))`,
                ),
                ["Back to the threads", "Done: resolve this thread", "Open in full view", "More"],
            );

            // ⋯ lists its helpers; it has none.
            await inPage(
                `document.querySelector('.talaria-thread-head [aria-label="More"]').click(); return "null"`,
            );
            await until(() => has(".talaria-menu"), "the thread's menu");
            assert.match(
                await inPage<string>(
                    `return JSON.stringify(document.querySelector(".talaria-menu").textContent)`,
                ),
                /Helpers and subagents[\s\S]*No helpers yet/,
            );
            assert.doesNotMatch(
                await inPage<string>(
                    `return JSON.stringify(document.querySelector(".talaria-menu").textContent)`,
                ),
                /Open in full view/,
            );
            await inPage(
                `document.querySelector('.talaria-thread-head [aria-label="More"]').click(); return "null"`,
            );

            // Done resolves it, and the panel goes back to the list.
            await inPage(`document.querySelector(".talaria-done").click(); return "null"`);
            await until(
                () =>
                    Promise.resolve(
                        app.sessions().find((each) => each.id === thread.id)?.archived === true,
                    ),
                "the thread resolved",
            );
            await until(async () => !(await has(".talaria-thread-view")), "back to the list");
        } finally {
            await page.setViewport(PHONE);
        }
    },
);
