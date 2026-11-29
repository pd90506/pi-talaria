// Worktrees: a session or a fork works in a git checkout of its own, made from the folder as it is, and removable.
import {
    type App,
    cleanUp,
    context,
    lastText,
    modelTexts,
    newSession,
    openApp,
    owner,
    root,
    say,
    scriptedModel,
    until,
    offerSubagents,
} from "./helpers.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { FauxResponseStep } from "@earendil-works/pi-ai";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";
import { SubagentsDoc } from "../src/server/docs.ts";

/** Asked to, the model writes a file in its folder. */
const route: FauxResponseStep = (request) => {
    const { role, text } = lastText(request as never);

    if (role === "toolResult") {
        return fauxAssistantMessage([fauxText("written")]);
    }

    if (text.endsWith("write the plan")) {
        return fauxAssistantMessage(
            [fauxToolCall("write", { path: "plan.md", content: "approach B\n" })],
            { stopReason: "toolUse" },
        );
    }

    if (text.endsWith("work slowly")) {
        return fauxAssistantMessage([fauxToolCall("bash", { command: "sleep 5" })], {
            stopReason: "toolUse",
        });
    }

    if (text.endsWith("start a helper")) {
        return fauxAssistantMessage(
            [fauxToolCall("subagent", { action: "spawn", name: "helper", message: "look around" })],
            { stopReason: "toolUse" },
        );
    }

    return fauxAssistantMessage([fauxText(`echo: ${text}`)]);
};

let app: App;
const repo = join(root, "repo");
const gitIn = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

before(async () => {
    mkdirSync(join(repo, "app"), { recursive: true });
    gitIn(repo, "init", "-q");
    // As written: a Windows runner's `core.autocrlf` would check files out with CRLF.
    gitIn(repo, "config", "core.autocrlf", "false");
    gitIn(repo, "config", "user.email", "t@example.com");
    gitIn(repo, "config", "user.name", "T");
    writeFileSync(join(repo, "app", "main.ts"), "export const answer = 1;\n");
    writeFileSync(join(repo, ".gitignore"), "node_modules/\n");
    gitIn(repo, "add", "-A");
    gitIn(repo, "commit", "-qm", "init");
    // Uncommitted work, a new file, and an ignored one: the first two come along into a worktree.
    writeFileSync(join(repo, "app", "main.ts"), "export const answer = 2;\n");
    writeFileSync(join(repo, "app", "notes.md"), "new notes\n");
    mkdirSync(join(repo, "node_modules"));
    writeFileSync(join(repo, "node_modules", "big.js"), "ignored\n");
    app = await openApp(scriptedModel(route));
    offerSubagents(app);
});

after(async () => {
    await app?.close();
    cleanUp();
});

test("a session in its own worktree starts with the folder as it is, on a branch of its own, and works apart", async () => {
    const { id } = await app.commands.createSession(owner(app), {
        cwd: join(repo, "app"),
        title: "Try B",
        worktree: true,
    });

    await app.commands.configure(id, owner(app), {
        model: { provider: "faux", modelId: "faux-1" },
    });
    const worktree = app.sessionMeta(id)!.worktree!;

    assert.match(worktree.branch, /^pocket\/try-b-[0-9a-f]{6}$/);
    assert.equal(worktree.source, join(repo, "app"));
    assert.ok(worktree.path.startsWith(join(root, "data", "worktrees")));
    const cwd = app.cwdOf(id);

    assert.equal(cwd, join(worktree.path, "app"), "the same folder within the repository");
    assert.equal(
        readFileSync(join(cwd, "main.ts"), "utf8"),
        "export const answer = 2;\n",
        "uncommitted changes came along",
    );
    assert.equal(
        readFileSync(join(cwd, "notes.md"), "utf8"),
        "new notes\n",
        "new files came along",
    );
    assert.equal(existsSync(join(worktree.path, "node_modules")), false, "ignored files did not");
    assert.equal(gitIn(cwd, "rev-parse", "--abbrev-ref", "HEAD"), worktree.branch);

    await say(app, id, "write the plan");
    assert.equal(existsSync(join(cwd, "plan.md")), true);
    assert.equal(
        existsSync(join(repo, "app", "plan.md")),
        false,
        "the original folder is untouched",
    );

    // With uncommitted changes, removing asks for force; the branch stays either way.
    await assert.rejects(app.commands.removeWorktree(id, owner(app), false), { status: 409 });
    await app.commands.removeWorktree(id, owner(app), true);
    assert.equal(existsSync(worktree.path), false);
    assert.equal(app.sessionMeta(id)?.worktree, undefined);
    assert.equal(
        app.cwdOf(id),
        join(repo, "app"),
        "the session works in the original folder again",
    );
    assert.match(gitIn(repo, "branch", "--list", worktree.branch), new RegExp(worktree.branch));
});

test("a worktree Pi is working in stays until Pi stops", async () => {
    const { id } = await app.commands.createSession(owner(app), {
        cwd: join(repo, "app"),
        worktree: true,
    });

    await app.commands.configure(id, owner(app), {
        model: { provider: "faux", modelId: "faux-1" },
    });
    const { submissionId } = await app.commands.submit(id, owner(app), {
        text: "work slowly",
        requestId: "slow",
    });

    await until(() => app.isBusy(id), "Pi to start");
    await assert.rejects(app.commands.removeWorktree(id, owner(app), true), {
        status: 409,
        message: /Pi is working in the worktree/,
    });
    await app.commands.abort(id, owner(app));
    await (await app.harness.submission(submissionId, context))!.wait(context);
    await until(() => !app.isBusy(id), "Pi to stop");
    await app.commands.removeWorktree(id, owner(app), true);
});

test("a worktree another session reaches through a symbolic link stays too", async () => {
    const { id } = await app.commands.createSession(owner(app), {
        cwd: join(repo, "app"),
        worktree: true,
    });
    const link = join(root, "worktree-link");

    symlinkSync(app.sessionMeta(id)!.worktree!.path, link, "dir");
    await newSession(app, link);
    await assert.rejects(app.commands.removeWorktree(id, owner(app), true), {
        status: 409,
        message: /works in this worktree too/,
    });
});

test("a worktree another session works in stays, and a session's subagents leave it with the session", async () => {
    const { id } = await app.commands.createSession(owner(app), {
        cwd: join(repo, "app"),
        worktree: true,
    });

    await app.commands.configure(id, owner(app), {
        model: { provider: "faux", modelId: "faux-1" },
    });
    const worktree = app.sessionMeta(id)!.worktree!;

    await say(app, id, "start a helper");
    await until(
        async () =>
            (await modelTexts(app, id)).some((text) => text.includes("[subagent helper answered")),
        "the helper to report",
    );
    const helper = (await app.harness.snapshot(SubagentsDoc, id, context))!.agents.helper!
        .conversationId;

    // Pi answers the report too: everything settles before the worktree may go.
    await until(
        () => !app.isBusy(id) && !app.isBusy(helper),
        "the session and its helper to be done",
    );
    assert.equal(app.cwdOf(helper), join(worktree.path, "app"));

    // A fork made without a worktree of its own works in this one.
    const page = await (await app.harness.conversation(id, context))!.entries(
        {},
        50,
        undefined,
        context,
    );
    const reply = page.items.find((entry) => entry.kind === "pi.assistant")!;
    const { id: fork } = await app.commands.fork(id, owner(app), { entryId: Number(reply.id) });

    await assert.rejects(app.commands.removeWorktree(id, owner(app), true), {
        status: 409,
        message: /works in this worktree too/,
    });
    await app.commands.configure(fork, owner(app), { cwd: join(repo, "app") });

    await app.commands.removeWorktree(id, owner(app), true);
    assert.equal(app.cwdOf(id), join(repo, "app"));
    assert.equal(app.cwdOf(helper), join(repo, "app"), "the helper went back with it");
});

test("each thread started with a worktree works on a clean branch of its own; resolving removes it only once merged", async () => {
    const lead = await newSession(app);

    await app.commands.configure(lead, owner(app), {
        model: { provider: "faux", modelId: "faux-1" },
    });
    await say(app, lead, "hello");
    const start = (title: string) =>
        app.linkedSessions.start(
            lead,
            { title, message: "a task", cwd: join(repo, "app"), thread: true, worktree: true },
            `thread-${title}`,
        );
    const one = await start("One");
    const two = await start("Two");
    const first = app.sessionMeta(one.session)!.worktree!;
    const second = app.sessionMeta(two.session)!.worktree!;

    assert.notEqual(first.path, second.path);
    assert.notEqual(first.branch, second.branch);
    assert.equal(app.cwdOf(one.session), join(first.path, "app"));
    assert.equal(
        readFileSync(join(first.path, "app", "main.ts"), "utf8"),
        "export const answer = 1;\n",
        "the last commit only: the folder's uncommitted work stays out",
    );
    assert.equal(existsSync(join(first.path, "app", "notes.md")), false);
    assert.equal((await start("One")).session, one.session, "a repeat makes no second worktree");

    await until(async () => !app.busyConversations().includes(one.session), "thread one idle");
    await until(async () => !app.busyConversations().includes(two.session), "thread two idle");

    // Thread one commits work nobody merged: resolving it keeps the worktree and the branch.
    writeFileSync(join(first.path, "app", "one.ts"), "1\n");
    gitIn(first.path, "add", "-A");
    gitIn(first.path, "commit", "-qm", "one");
    const kept = await app.linkedSessions.archive(
        lead,
        { to: one.address, archived: true, tidy: true },
        "resolve-one",
    );

    assert.equal(kept.archived, true);
    assert.match(kept.worktree ?? "", /not merged/);
    assert.ok(existsSync(first.path));

    // Thread two has nothing unmerged: its worktree and branch go, and it is back in the folder.
    const gone = await app.linkedSessions.archive(
        lead,
        { to: two.address, archived: true, tidy: true },
        "resolve-two",
    );

    assert.match(gone.worktree ?? "", /removed/);
    assert.equal(existsSync(second.path), false);
    assert.equal(gitIn(repo, "branch", "--list", second.branch), "");
    assert.equal(app.sessionMeta(two.session)?.worktree, undefined);
    assert.equal(app.cwdOf(two.session), join(repo, "app"));

    // Work for it again: it gets a new worktree and branch first, never the folder other threads share.
    await app.linkedSessions.send(lead, { to: two.address, message: "a follow-up" }, "again-two");
    const again = app.sessionMeta(two.session)!.worktree!;

    assert.ok(again, "a new worktree");
    assert.notEqual(again.path, second.path);
    assert.equal(app.cwdOf(two.session), join(again.path, "app"));
    assert.equal(app.sessionMeta(two.session)?.rebranch, undefined);
});

test("a thread asked for a worktree in a folder outside git works in the folder", async () => {
    const plain = join(root, "plain");

    mkdirSync(plain, { recursive: true });
    const lead = await newSession(app);

    await app.commands.configure(lead, owner(app), {
        model: { provider: "faux", modelId: "faux-1" },
    });
    await say(app, lead, "hello");
    const { session } = await app.linkedSessions.start(
        lead,
        { message: "a task", cwd: plain, thread: true, worktree: true },
        "plain-thread",
    );

    assert.equal(app.cwdOf(session), plain);
    assert.equal(app.sessionMeta(session)?.worktree, undefined);
});
