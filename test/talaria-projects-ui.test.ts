// Projects' page in a real Chromium, at a phone's size: the sidebar's place opens it, the form makes a project, and the
// app opens the new project's coordinator; back on the page, the project is listed.
import {
    type App,
    cleanUp,
    context,
    lastText,
    loadTools,
    openApp,
    root,
    say,
    scriptedModel,
    until,
} from "./helpers.ts";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Browsers } from "../src/server/browser.ts";
import { findBrowser } from "../src/server/browser/discovery.ts";
import type { BrowserPage } from "../src/server/browser/page.ts";
import type { ConversationId } from "@earendil-works/pi-durable";
import { ArtifactBodyDoc, ArtifactsDoc } from "../src/server/docs.ts";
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

    // "Post your checklist" has a thread post one; everything else is echoed.
    app = await openApp(
        scriptedModel((model) => {
            const last = lastText(model as never);
            const all = JSON.stringify((model as { messages: unknown[] }).messages);

            // A subagent answers at once; "Ask a checker" starts one.
            if (/You are the subagent \\"/.test(all)) {
                return fauxAssistantMessage([fauxText("checked")]);
            }

            if (last.role === "user" && last.text === "Ask a checker") {
                return fauxAssistantMessage(
                    [
                        fauxToolCall("subagent", {
                            action: "spawn",
                            name: "checker",
                            message: "Check.",
                        }),
                    ],
                    { stopReason: "toolUse" },
                );
            }

            return last.role === "user" && last.text.includes("Post your checklist")
                ? fauxAssistantMessage(
                      [
                          fauxToolCall("project_thread", {
                              action: "checklist",
                              text: "Write the notes\n\n✓ Read the changes\n✱ Draft the notes\n○ Check the links",
                          }),
                      ],
                      { stopReason: "toolUse" },
                  )
                : fauxAssistantMessage([fauxText(`echo: ${last.text}`)]);
        }),
    );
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

/** With PI_TALARIA_SHOTS set, a screenshot of the page there, once what moves has settled. */
async function shoot(name: string) {
    if (process.env.PI_TALARIA_SHOTS !== undefined) {
        await new Promise((resolve) => setTimeout(resolve, 800));
        writeFileSync(
            join(process.env.PI_TALARIA_SHOTS, `${name}.jpg`),
            (await page.screenshot({})).data,
            "base64",
        );
    }
}

after(async () => {
    await browsers?.closeAll({ final: true });
    server?.closeAllConnections();
    server?.close();
    await app?.close();
    cleanUp();
});

test("the Projects page makes a project and opens its coordinator", real, async () => {
    await page.navigate(`${base}/`);
    await until(() => has('.nav-ext[title="Projects"]'), "the Projects place in the sidebar");
    await inPage(`document.querySelector('.nav-ext[title="Projects"]').click(); return "null"`);
    await until(() => has(".talaria-pnew"), "the Projects page");
    assert.equal(await has(".talaria-pcard"), false);
    assert.equal(await has(".ext-page .board-head"), false, "the page draws its own title");

    if (process.env.PI_TALARIA_SHOTS !== undefined) {
        const shot = await page.screenshot({ fullPage: true });

        writeFileSync(join(process.env.PI_TALARIA_SHOTS, "empty.jpg"), shot.data, "base64");
    }

    // New project opens a sheet with the form. Type a name the way a person does, then make it.
    await inPage(`document.querySelector(".talaria-pnew").click(); return "null"`);
    await until(() => has(".talaria-new input"), "the New project sheet");
    await inPage(`
        const input = document.querySelector(".talaria-new input");
        input.value = "Phone App";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        return "null";
    `);

    // Its goal, and a folder picked with the folder picker over the sheet: never typed into the form.
    await inPage(`
        const goal = document.querySelector(".talaria-new textarea");
        goal.value = "Ship the phone app";
        goal.dispatchEvent(new Event("input", { bubbles: true }));
        document.querySelector(".talaria-folder-add").click();
        return "null";
    `);
    await until(() => has(".folder-pick-layer .folder-sheet .fp-crumb.here"), "the folder picker");
    assert.equal(await has(".talaria-new"), true, "the New project sheet stays under the picker");

    // Esc closes the picker alone; the sheet under it stays.
    await inPage(`
        document.querySelector(".folder-pick-layer .fp-list").dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
        return "null";
    `);
    await until(
        async () => !(await has(".folder-pick-layer .folder-sheet")),
        "the picker to close",
    );
    assert.equal(await has(".talaria-new"), true, "the New project sheet is still there");

    // Again: type the folder's path into the picker, go there, and add it.
    await inPage(`document.querySelector(".talaria-folder-add").click(); return "null"`);
    await until(() => has(".folder-pick-layer .fp-crumb.here"), "the folder picker again");
    await inPage(
        `document.querySelector(".folder-pick-layer .fp-crumb.here").click(); return "null"`,
    );
    await until(() => has(".folder-pick-layer .fp-path-input input"), "the path field");
    await inPage(`
        const input = document.querySelector(".folder-pick-layer .fp-path-input input");
        input.value = ${JSON.stringify(root)};
        input.dispatchEvent(new Event("input", { bubbles: true }));
        return "null";
    `);
    await until(
        () =>
            inPage<boolean>(
                `return JSON.stringify(!document.querySelector(".folder-pick-layer .fp-path-input button[type=submit]").disabled)`,
            ),
        "the path typed",
    );
    await new Promise((done) => setTimeout(done, 50));
    await inPage(
        `document.querySelector(".folder-pick-layer .fp-path-input").requestSubmit(); return "null"`,
    );
    await until(
        async () =>
            (await inPage<string>(
                `return JSON.stringify(document.querySelector(".folder-pick-layer .fp-target .mono")?.textContent ?? "")`,
            )) === root,
        "the picker in the folder",
    );

    if (process.env.PI_TALARIA_SHOTS !== undefined) {
        await new Promise((done) => setTimeout(done, 400));
        const shot = await page.screenshot({ fullPage: true });

        writeFileSync(join(process.env.PI_TALARIA_SHOTS, "picker.jpg"), shot.data, "base64");
    }

    await inPage(
        `document.querySelector(".folder-pick-layer .fp-buttons .button.primary").click(); return "null"`,
    );
    await until(
        async () =>
            (await inPage<string>(
                `return JSON.stringify(document.querySelector(".talaria-folder .mono")?.textContent ?? "")`,
            )) === root,
        "the folder in the form",
    );
    assert.equal(await has(".folder-pick-layer .folder-sheet"), false);

    if (process.env.PI_TALARIA_SHOTS !== undefined) {
        const shot = await page.screenshot({ fullPage: true });

        writeFileSync(join(process.env.PI_TALARIA_SHOTS, "new-project.jpg"), shot.data, "base64");
    }

    const submit = `document.querySelector(".talaria-new button[type=submit]")`;

    await until(
        () => inPage<boolean>(`return JSON.stringify(!${submit}.disabled)`),
        "the button to be ready",
    );
    await inPage(`${submit}.click(); return "null"`);
    await until(
        async () =>
            /\/s\/\d+/.test(await inPage<string>(`return JSON.stringify(location.pathname)`)),
        "the coordinator to open",
    );
    const coordinator = app
        .sessions()
        .find((each) => each.cwd === join(root, "pip", "projects", "phone-app"));

    assert.ok(coordinator, "a coordinator in the project's folder");
    assert.deepEqual(
        JSON.parse(
            readFileSync(join(root, "pip", "projects", "phone-app", "project.json"), "utf8"),
        ),
        { name: "Phone App", folders: [root], goal: "Ship the phone app" },
    );
    assert.equal(
        await inPage<string>(`return JSON.stringify(location.pathname)`),
        `/s/${coordinator.id}`,
    );

    // Back on the page, from home, the project is listed.
    await page.navigate(`${base}/`);
    await until(() => has('.nav-ext[title="Projects"]'), "the Projects place in the sidebar");
    await inPage(`document.querySelector('.nav-ext[title="Projects"]').click(); return "null"`);
    await until(
        async () =>
            (await inPage<string>(
                `return JSON.stringify(document.querySelector(".talaria-projects .talaria-name")?.textContent ?? "")`,
            )) === "Phone App",
        "the project in the list",
    );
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
});

test("the Projects page shows cards, and pins a project under Pinned", real, async () => {
    const coordinator = app
        .sessions()
        .find((each) => each.cwd === join(root, "pip", "projects", "phone-app"))!;
    const lead = coordinator.id as unknown as ConversationId;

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

    await page.navigate(`${base}/`);
    await until(() => has('.nav-ext[title="Projects"]'), "the Projects place in the sidebar");
    await inPage(`document.querySelector('.nav-ext[title="Projects"]').click(); return "null"`);
    await until(() => has(".talaria-pcard"), "the project's card");
    // Nothing pinned yet: the cards show with no section heading.
    assert.equal(await has(".talaria-psection h2"), false);

    // Its ⋯ menu pins it: it moves under Pinned.
    await inPage(`document.querySelector(".talaria-pmore").click(); return "null"`);
    await until(() => has(".talaria-pcard-host .talaria-pmenu button"), "the card's menu");
    await inPage(
        `document.querySelector(".talaria-pcard-host .talaria-pmenu button").click(); return "null"`,
    );
    await until(() => has(".talaria-psection-pinned .talaria-pcard"), "the project under Pinned");
    assert.deepEqual(
        await inPage<string[]>(
            `return JSON.stringify([...document.querySelectorAll(".talaria-psection h2")].map((each) => each.textContent.trim()))`,
        ),
        ["Pinned"],
    );
    assert.equal(
        await inPage<boolean>(
            `return JSON.stringify(document.documentElement.scrollWidth <= window.innerWidth)`,
        ),
        true,
        "nothing wider than the phone",
    );

    if (process.env.PI_TALARIA_SHOTS !== undefined) {
        const shot = await page.screenshot({ fullPage: true });

        writeFileSync(join(process.env.PI_TALARIA_SHOTS, "pinned.jpg"), shot.data, "base64");
    }

    // Unpinned again, for the tests after this one.
    await inPage(`document.querySelector(".talaria-pmore").click(); return "null"`);
    await until(() => has(".talaria-pcard-host .talaria-pmenu button"), "the card's menu");
    await inPage(
        `document.querySelector(".talaria-pcard-host .talaria-pmenu button").click(); return "null"`,
    );
    await until(async () => !(await has(".talaria-psection-pinned")), "the project unpinned");
});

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
                    (await inPage<string>(
                        `return JSON.stringify(document.querySelector(".talaria-nav-row:not(.talaria-nav-pip) .talaria-nav-name")?.textContent ?? "")`,
                    )) === "Phone App",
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
                `document.querySelector(".talaria-nav-row:not(.talaria-nav-pip)").click(); return "null"`,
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
            // The project's summary is not in the panel; its memory is in the Context tab, not here.
            assert.equal(await has(".talaria-panel-summary, .ext-panel .talaria-toggle"), false);
            assert.equal(await has('.talaria-panel-head [aria-label="Project memory"]'), false);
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

            // The Context tab lists the project's folders, its own first, each folded until opened; a file opens
            // in the viewer, as in the Files tab.
            const projectFolder = join(root, "pip", "projects", "phone-app");
            const projectJson = join(projectFolder, "project.json");
            const before = readFileSync(projectJson, "utf8");
            const extra = mkdtempSync(join(root, "workspace-"));

            writeFileSync(join(extra, "notes.md"), "# Notes\n");
            writeFileSync(
                projectJson,
                JSON.stringify({ ...JSON.parse(before), folders: [extra] }, null, 4),
            );

            try {
                await page.navigate(`${base}/s/${coordinator.id}`);
                await until(async () => {
                    if (!(await has(".talaria-context"))) {
                        await inPage(
                            `(await import("/extension-ui.js")).openExtPanel("talaria-projects", "project-context"); return "null"`,
                        );
                    }

                    return has(".talaria-context .ft-root-row");
                }, "the Context tab's folders");
                const roots = () =>
                    inPage<{ label: string; path: string; open: string }[]>(
                        `return JSON.stringify([...document.querySelectorAll(".ft-root-row")].map((each) => ({
                            label: each.querySelector(".ft-name").textContent,
                            path: each.dataset.path,
                            open: each.getAttribute("aria-expanded"),
                        })))`,
                    );

                await until(async () => (await roots()).length === 2, "both folders");
                assert.deepEqual(await roots(), [
                    { label: "Project folder", path: projectFolder, open: "false" },
                    { label: extra.split("/").pop()!, path: extra, open: "false" },
                ]);
                // What the project works on (its goal, given when it was made), and no Instructions or Memory.
                assert.deepEqual(
                    await inPage<string[]>(
                        `return JSON.stringify([...document.querySelectorAll(".talaria-context-section h3")].map((each) => each.textContent))`,
                    ),
                    ["Working on"],
                    "no Instructions or Memory",
                );

                // Open the workspace folder, then its file.
                await inPage(`document.querySelectorAll(".ft-root-row")[1].click(); return "null"`);
                await until(
                    () => has(`.ft-row.file[data-path="${join(extra, "notes.md")}"]`),
                    "the folder's file",
                );
                await inPage(
                    `document.querySelector('.ft-row.file[data-path="${join(extra, "notes.md")}"]').click(); return "null"`,
                );
                await until(
                    async () =>
                        (await inPage<string>(
                            `return JSON.stringify(document.querySelector(".talaria-context .ft-view-name")?.textContent ?? "")`,
                        )) === "notes.md",
                    "the file in the viewer",
                );
                await until(
                    () =>
                        inPage<boolean>(
                            `return JSON.stringify(document.querySelector(".talaria-context .ft-view")?.textContent.includes("Notes") === true)`,
                        ),
                    "the file's text",
                );
                await shoot("context-folders-phone");

                // The project's own folder opens too, and folds again.
                await inPage(
                    `document.querySelector(".talaria-context .ft-view-head button").click(); return "null"`,
                );
                await inPage(`document.querySelectorAll(".ft-root-row")[0].click(); return "null"`);
                await until(
                    () => has(`.ft-row.file[data-path="${projectJson}"]`),
                    "the project's own files",
                );
                assert.equal(
                    await inPage<boolean>(
                        `return JSON.stringify(document.querySelector(".ext-panel").scrollWidth <= document.querySelector(".ext-panel").clientWidth)`,
                    ),
                    true,
                    "nothing wider than the panel",
                );

                // On a desktop, beside the coordinator, the folders opened stay open for the tab.
                await page.setViewport({ width: 1440, height: 900, scale: 1, mobile: false });
                await page.navigate(`${base}/s/${coordinator.id}`);
                await until(async () => {
                    if (!(await has(".talaria-context"))) {
                        await inPage(
                            `(await import("/extension-ui.js")).openExtPanel("talaria-projects", "project-context"); return "null"`,
                        );
                    }

                    return has(`.ft-row.file[data-path="${join(extra, "notes.md")}"]`);
                }, "the folders as they were left");
                assert.deepEqual(
                    (await roots()).map((each) => each.open),
                    ["true", "true"],
                );
                await shoot("context-folders-desktop");
            } finally {
                writeFileSync(projectJson, before);
            }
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
        // The thread posts its checklist, as a thread does at its start.
        await say(app, thread.id as unknown as ConversationId, "Post your checklist");
        await until(
            () => !app.isBusy(thread.id as unknown as ConversationId),
            "the thread to post its checklist",
        );

        try {
            await page.navigate(`${base}/s/${coordinator.id}`);
            // The coordinator opens with its threads beside it. The dock is the project's: Threads, Context, and
            // Artifacts, with no Files, Changes, or Browser; and the coordinator has no Design button.
            await until(
                () => has('.dock-head [data-tab="ext:talaria-projects:project"].on'),
                "the Threads tab",
            );
            assert.deepEqual(
                await inPage<string[]>(
                    `return JSON.stringify([...document.querySelectorAll(".dock-tabs [role=tab]")].map((each) => each.textContent.trim()))`,
                ),
                ["Threads", "Context", "Artifacts"],
            );
            assert.equal(await has('.topbar .ext-top-button[data-module="design"]'), false);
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
            // Its checklist shows in its conversation as a card, as Claude's threads show theirs, not pinned above it.
            const inFrame = <T>(script: string) =>
                inPage<T>(
                    `const doc = document.querySelector(".talaria-thread-frame").contentDocument; ${script}`,
                );
            const steps = () =>
                inFrame<string[]>(
                    `return JSON.stringify([...doc.querySelectorAll(".transcript .talaria-checklist li")].map((each) => each.dataset.state + " " + each.textContent.replace(/\\s+/g, " ").trim()))`,
                );

            await until(async () => (await steps()).length === 3, "the checklist in the thread");
            assert.deepEqual(await steps(), [
                "done Read the changes",
                "doing Draft the notes",
                "todo Check the links",
            ]);
            assert.equal(
                await inFrame<string>(
                    `return JSON.stringify(doc.querySelector(".talaria-checklist-count").textContent)`,
                ),
                "1/3",
            );
            assert.equal(
                await has(".talaria-thread-view > .talaria-checklist"),
                false,
                "no checklist pinned above the thread",
            );
            // A tap on its head folds it to its line, and another opens it.
            await inFrame(`doc.querySelector(".talaria-checklist-head").click(); return "null"`);
            await until(async () => (await steps()).length === 0, "the checklist folded");
            await inFrame(`doc.querySelector(".talaria-checklist-head").click(); return "null"`);
            await until(async () => (await steps()).length === 3, "the checklist open again");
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

            // ⋯ lists its subagents and helpers, running then done; it has none.
            await inPage(
                `document.querySelector('.talaria-thread-head [aria-label="More"]').click(); return "null"`,
            );
            await until(() => has(".talaria-menu"), "the thread's menu");
            await until(
                async () =>
                    /No subagents or helpers yet/.test(
                        await inPage<string>(
                            `return JSON.stringify(document.querySelector(".talaria-menu").textContent)`,
                        ),
                    ),
                "no agents in the thread's menu",
            );
            await inPage(
                `document.querySelector('.talaria-thread-head [aria-label="More"]').click(); return "null"`,
            );

            // Once it started a subagent that finished, ⋯ lists it under Done.
            await loadTools(app, thread.id as unknown as ConversationId, "subagent");
            await say(app, thread.id as unknown as ConversationId, "Ask a checker");
            await until(
                async () =>
                    (await app.subagents()).some(
                        (each) => each.id === thread.id && each.name === "checker" && !each.busy,
                    ),
                "the checker done",
            );
            await inPage(
                `document.querySelector('.talaria-thread-head [aria-label="More"]').click(); return "null"`,
            );
            await until(() => has(".talaria-menu"), "the thread's menu");
            await until(
                async () =>
                    /Running · 0[\s\S]*None running[\s\S]*Done · 1[\s\S]*checker/.test(
                        await inPage<string>(
                            `return JSON.stringify(document.querySelector(".talaria-menu").textContent)`,
                        ),
                    ),
                "the checker under Done in the thread's menu",
            );
            await shoot("thread-agents-menu");
            assert.doesNotMatch(
                await inPage<string>(
                    `return JSON.stringify(document.querySelector(".talaria-menu").textContent)`,
                ),
                /Open in full view/,
            );

            // The subagent opens in the panel, under its thread, not in full view; Back goes to the thread.
            const before = await inPage<string>(`return JSON.stringify(location.pathname)`);
            const checker = (await app.subagents()).find(
                (each) => each.id === thread.id && each.name === "checker",
            );

            await inPage(
                `[...document.querySelectorAll(".talaria-menu .talaria-agent")].find((each) => /checker/.test(each.textContent)).click(); return "null"`,
            );
            await until(
                async () =>
                    /checker/.test(
                        await inPage<string>(
                            `return JSON.stringify(document.querySelector(".talaria-thread-name")?.textContent ?? "")`,
                        ),
                    ),
                "the checker in the panel",
            );
            assert.equal(await inPage<string>(`return JSON.stringify(location.pathname)`), before);
            assert.equal(await has(".talaria-menu"), false);
            assert.match(
                await inPage<string>(
                    `return JSON.stringify(document.querySelector(".talaria-thread-frame").getAttribute("src"))`,
                ),
                new RegExp(`^/s/${checker?.conversationId}\\?frame=thread$`),
            );
            assert.deepEqual(
                await inPage<string[]>(
                    `return JSON.stringify([...document.querySelectorAll(".talaria-thread-head .icon-button")].map((each) => each.getAttribute("aria-label")))`,
                ),
                [`Back to ${thread.title}`, "Open in full view"],
            );
            // Inside, no "Back to main session" (the head has Back), and its box says it messages the subagent.
            await until(
                async () =>
                    (await inFrame<string>(
                        `return JSON.stringify(doc?.querySelector(".composer textarea")?.placeholder ?? "")`,
                    )) === "Message this subagent…",
                "the subagent's message box in the frame",
            );
            assert.equal(
                await inFrame<boolean>(
                    `return JSON.stringify(doc.querySelector(".parent-session") !== null)`,
                ),
                false,
            );
            await shoot("thread-subagent");
            await inPage(
                `document.querySelector('.talaria-thread-head [aria-label^="Back to"]').click(); return "null"`,
            );
            await until(
                async () => await has(".talaria-done"),
                "back to the thread from the subagent",
            );

            // In the thread's own conversation, its subagent's Open → opens it here too, not in full view.
            await until(
                async () =>
                    await inFrame<boolean>(
                        `return JSON.stringify(doc?.querySelector(".step-open, .report-head .link") != null)`,
                    ),
                "the subagent's Open in the thread",
            );
            await inFrame(
                `doc.querySelector(".step-open, .report-head .link").click(); return "null"`,
            );
            await until(
                async () =>
                    /checker/.test(
                        await inPage<string>(
                            `return JSON.stringify(document.querySelector(".talaria-thread-name")?.textContent ?? "")`,
                        ),
                    ),
                "the checker in the panel from the thread's Open",
            );
            assert.equal(await inPage<string>(`return JSON.stringify(location.pathname)`), before);
            await inPage(
                `document.querySelector('.talaria-thread-head [aria-label^="Back to"]').click(); return "null"`,
            );
            await until(async () => await has(".talaria-done"), "back to the thread again");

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

test(
    "A thread in full view is a session: a session's dock and Design; its artifacts are in its project's Artifacts tab",
    real,
    async () => {
        const coordinator = app
            .sessions()
            .filter((each) => each.cwd === join(root, "pip", "projects", "phone-app"))
            .sort((a, b) => Number(a.id) - Number(b.id))[0]!;
        const thread = app.sessions().find((each) => each.title === "Count the files")!;
        const tabs = () =>
            inPage<string[]>(
                `return JSON.stringify([...document.querySelectorAll(".dock-tabs [role=tab]")].map((each) => each.textContent.trim()))`,
            );

        // The thread publishes a page, as a thread's work does.
        await app.harness.commit(async (tx) => {
            const doc = await tx.doc(ArtifactsDoc, thread.id as unknown as ConversationId);

            doc.items["notes-page"] = {
                title: "The notes, as a page",
                type: "html",
                versions: [{ version: 1, createdAt: Date.now(), size: 120 } as never],
            };
            await tx.doc(ArtifactBodyDoc, thread.id as unknown as ConversationId, "notes-page@1", {
                content:
                    "<!doctype html><body style='font:48px sans-serif;margin:40px'><h1>Notes</h1><p>Counted 12 files.</p></body>",
            });
        }, context);

        await page.setViewport({ width: 1440, height: 900, scale: 1, mobile: false });

        try {
            // In full view, the thread's dock is a session's: no project tabs; and its top bar has Design.
            await page.navigate(`${base}/s/${thread.id}`);
            await until(
                () => has('.topbar .ext-top-button[data-module="design"]'),
                "Design in the thread's top bar",
            );
            await shoot("thread-full-view");
            await inPage(
                `document.querySelector(".topbar .top-toggle[aria-label='Side panel']").click(); return "null"`,
            );
            await until(async () => (await tabs()).length > 0, "the dock's tabs");
            assert.deepEqual((await tabs()).slice(0, 2), ["Files", "Changes"]);
            assert.equal(
                (await tabs()).some((tab) => ["Threads", "Context", "Artifacts"].includes(tab)),
                false,
            );

            await shoot("thread-full-dock");

            // Beside the coordinator, the Context tab, and the Artifacts tab lists the thread's page, under its thread.
            await page.navigate(`${base}/s/${coordinator.id}`);
            await until(() => has(".dock-head"), "the coordinator's dock");
            await inPage(
                `(await import("/extension-ui.js")).openExtPanel("talaria-projects", "project-context"); return "null"`,
            );
            await until(() => has(".talaria-context .folder-tree"), "the Context tab");
            await shoot("context-tab");
            await page.navigate(`${base}/s/${coordinator.id}`);
            await until(() => has(".dock-head"), "the coordinator's dock");
            await inPage(
                `(await import("/extension-ui.js")).openExtPanel("talaria-projects", "project-artifacts"); return "null"`,
            );
            await until(
                async () =>
                    await inPage<boolean>(
                        `return JSON.stringify([...document.querySelectorAll(".talaria-artifact")].some((each) => each.textContent.includes("The notes, as a page") && each.textContent.includes("Count the files")))`,
                    ),
                "the thread's artifact in the Artifacts tab",
            );

            // A tap shows it over the coordinator, not in its thread; closing it comes back to the Artifacts tab.
            await inPage(
                `[...document.querySelectorAll(".talaria-artifact")].find((each) => each.textContent.includes("The notes, as a page")).click(); return "null"`,
            );
            await until(() => has(".viewer iframe"), "the artifact's viewer");
            assert.equal(
                await inPage<string>(`return JSON.stringify(location.pathname)`),
                `/s/${coordinator.id}`,
                "the viewer opens over the coordinator",
            );
            assert.match(
                await inPage<string>(
                    `return JSON.stringify(document.querySelector(".viewer iframe").getAttribute("src"))`,
                ),
                new RegExp(`^/a/${thread.id}/notes-page/1`),
            );
            assert.equal(
                await has(".viewer button[title^='Go to']"),
                true,
                "it can go to its thread",
            );
            await inPage(`document.querySelector(".viewer-close").click(); return "null"`);
            await until(async () => !(await has(".viewer")), "the viewer closes");
            assert.equal(
                await inPage<string>(`return JSON.stringify(location.pathname)`),
                `/s/${coordinator.id}`,
            );
            assert.equal(await has(".talaria-artifact"), true, "still the Artifacts tab");

            if (process.env.PI_TALARIA_SHOTS !== undefined) {
                await new Promise((resolve) => setTimeout(resolve, 800));
                const shot = await page.screenshot({});

                writeFileSync(
                    join(process.env.PI_TALARIA_SHOTS, "artifacts-tab.jpg"),
                    shot.data,
                    "base64",
                );
            }
        } finally {
            await page.setViewport(PHONE);
        }
    },
);

test(
    "Project settings: a model list has a search box on top, and Enter picks what it found",
    real,
    async () => {
        const coordinator = app
            .sessions()
            .find((each) => each.cwd === join(root, "pip", "projects", "phone-app"))!;

        await page.setViewport({ width: 1280, height: 900, scale: 1, mobile: false });

        try {
            await page.navigate(`${base}/s/${coordinator.id}`);
            await until(() => has('button[title="Project settings"]'), "the settings button");
            await inPage(
                `document.querySelector('button[title="Project settings"]').click(); return "null"`,
            );
            await until(() => has(".talaria-ps-select-button"), "the model rows");
            assert.equal(
                await inPage<number>(
                    `return JSON.stringify(document.querySelectorAll(".talaria-ps-select-button").length)`,
                ),
                4,
                "coordinator, threads, subagents, and explore",
            );
            await inPage(
                `document.querySelector('[aria-label="Coordinator model"]').click(); return "null"`,
            );
            await until(() => has(".talaria-ps-select-pop .search input"), "the search box");
            await until(
                () =>
                    inPage<boolean>(
                        `return JSON.stringify(document.activeElement === document.querySelector(".talaria-ps-select-pop input"))`,
                    ),
                "the search box to take the focus",
            );
            // A list longer than its box scrolls: its rows keep their height (they once squeezed to fit).
            const heights = await inPage<number[]>(`
            document.querySelector(".talaria-ps-select-list").style.maxHeight = "60px";
            return JSON.stringify(
                [...document.querySelectorAll(".talaria-ps-option")].map(
                    (each) => each.getBoundingClientRect().height,
                ),
            );
        `);

            assert.ok(
                heights.length > 1 && heights.every((height) => height >= 28),
                JSON.stringify(heights),
            );
            await inPage(`
            const input = document.querySelector(".talaria-ps-select-pop input");
            input.value = "faux-2";
            input.dispatchEvent(new Event("input", { bubbles: true }));
            return "null";
        `);
            await until(
                async () =>
                    (
                        await inPage<string[]>(
                            `return JSON.stringify([...document.querySelectorAll(".talaria-ps-option")].map((each) => each.textContent.trim()))`,
                        )
                    ).join() === "faux-2",
                "only the model it finds",
            );
            await shoot("model-search");
            await inPage(`
            document.querySelector(".talaria-ps-select-pop input").dispatchEvent(
                new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
            );
            return "null";
        `);
            await until(async () => !(await has(".talaria-ps-select-pop")), "the list to close");
            await until(() => {
                const json = JSON.parse(
                    readFileSync(
                        join(root, "pip", "projects", "phone-app", "project.json"),
                        "utf8",
                    ),
                ) as { models?: { coordinator?: { model?: string } } };

                return json.models?.coordinator?.model === "faux/faux-2";
            }, "the coordinator's model to be saved");
        } finally {
            await page.setViewport(PHONE);
        }
    },
);

test(
    "Project settings → Environment: Add folder picks a folder with the folder picker, over the settings",
    real,
    async () => {
        const coordinator = app
            .sessions()
            .find((each) => each.cwd === join(root, "pip", "projects", "phone-app"))!;
        const folder = join(root, "work");
        const projectFile = join(root, "pip", "projects", "phone-app", "project.json");

        await page.setViewport({ width: 1280, height: 900, scale: 1, mobile: false });

        try {
            await page.navigate(`${base}/s/${coordinator.id}`);
            await until(() => has('button[title="Project settings"]'), "the settings button");
            await inPage(
                `document.querySelector('button[title="Project settings"]').click(); return "null"`,
            );
            await until(() => has(".settings-nav-item"), "the sections");
            await inPage(`
                [...document.querySelectorAll(".settings-nav-item")]
                    .find((each) => each.textContent.trim() === "Environment")
                    .click();
                return "null";
            `);
            await until(() => has(".talaria-ps-add"), "Add folder");
            assert.equal(await has(".talaria-ps-add input"), false, "no path to type");
            await inPage(`document.querySelector(".talaria-ps-add").click(); return "null"`);
            await until(() => has(".folder-pick-layer .fp-crumb.here"), "the folder picker");
            await inPage(
                `document.querySelector(".folder-pick-layer .fp-crumb.here").click(); return "null"`,
            );
            await until(() => has(".folder-pick-layer .fp-path-input input"), "the path field");
            await inPage(`
                const input = document.querySelector(".folder-pick-layer .fp-path-input input");
                input.value = ${JSON.stringify(folder)};
                input.dispatchEvent(new Event("input", { bubbles: true }));
                return "null";
            `);
            await new Promise((done) => setTimeout(done, 50));
            await inPage(
                `document.querySelector(".folder-pick-layer .fp-path-input").requestSubmit(); return "null"`,
            );
            await until(
                async () =>
                    (await inPage<string>(
                        `return JSON.stringify(document.querySelector(".folder-pick-layer .fp-target .mono")?.textContent ?? "")`,
                    )) === folder,
                "the picker in the folder",
            );
            await shoot("settings-picker");
            await inPage(
                `document.querySelector(".folder-pick-layer .fp-buttons .button.primary").click(); return "null"`,
            );
            await until(() => {
                const json = JSON.parse(readFileSync(projectFile, "utf8")) as {
                    folders?: string[];
                };

                return json.folders?.includes(folder) === true;
            }, "the folder to be saved");
            await until(
                async () =>
                    (
                        await inPage<string[]>(
                            `return JSON.stringify([...document.querySelectorAll(".talaria-ps-folder .mono")].map((each) => each.textContent))`,
                        )
                    ).includes(folder),
                "the folder listed",
            );
            assert.equal(await has(".settings-nav-item"), true, "the settings stay open");
            await shoot("settings-environment");
        } finally {
            await page.setViewport(PHONE);
        }
    },
);
