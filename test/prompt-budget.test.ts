import { cleanUp, newSession, openApp, say, scriptedModel } from "./helpers.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fauxAssistantMessage, fauxText } from "@earendil-works/pi-ai/providers/faux";

/**
 * About 5,000 tokens: tool schemas and this plain prose run at about 2.75 characters a token (Anthropic's count, Claude
 * Opus 5.5), not 4. A guard against a prompt that grows by accident, not a squeeze: a rule that makes the work better
 * is worth its tokens, and the pull request that needs more raises it.
 */
const LIMIT = 14_000;
/** Pi's own tools, and the owner's AGENTS.md and skills: not Pi Pocket's to count. */
const NOT_OURS = new Set(["read", "bash", "edit", "write", "project_context", "skills"]);
/**
 * pi-talaria's own tools and sections (FORK.md), with a budget of their own, so that `LIMIT` stays upstream's and a
 * sync from upstream is measured as upstream measures it. `project_thread` is the biggest: it is offered in every
 * session, though it works only in a project's.
 */
const FORK = new Set([
    "project_thread",
    "project_repo",
    "project_settings",
    "memory_files",
    "search_history",
    "dev_instance",
    "react",
    "decision",
]);
/**
 * Raised from 8,000 for the decision card (its tool and guide) and project_thread's checklist and title; from 9,500 for
 * project_settings (the coordinator reads its project's settings and changes the instructions, goal, and folders).
 */
const FORK_LIMIT = 10_100;

type Tool = { name: string; description: string; parameters: unknown };
type System = { sections?: Record<string, string>; toolsAdded?: Tool[] };

test("a new session's sections and tool schemas fit the prompt budget", async () => {
    let first: { messages: System[] } | undefined;
    const app = await openApp(
        scriptedModel((request) => {
            first ??= request as never;

            return fauxAssistantMessage([fauxText("ok")]);
        }),
    );

    await say(app, await newSession(app), "hello");
    await app.close();
    cleanUp();
    const items = first!.messages.flatMap((message) => [
        ...Object.entries(message.sections ?? {}).map(
            ([name, text]) => [name, String(text).length] as const,
        ),
        ...(message.toolsAdded ?? []).map(
            ({ name, description, parameters }) =>
                [name, JSON.stringify({ name, description, parameters }).length] as const,
        ),
    ]);
    const counted = items.filter(([name]) => !NOT_OURS.has(name)).sort((a, b) => b[1] - a[1]);
    const ours = counted.filter(([name]) => !FORK.has(name));
    const fork = counted.filter(([name]) => FORK.has(name));
    const sum = (list: (readonly [string, number])[]) =>
        list.reduce((total, [, size]) => total + size, 0);
    const total = sum(ours);
    const names = counted.map(([name]) => name);

    // A change in the request's shape must fail here, not pass with nothing counted.
    for (const name of ["preamble", "guidelines", "artifacts", "artifact", "deferred_tools"]) {
        assert.ok(names.includes(name), `the first request has ${name}`);
    }

    const biggest = (list: (readonly [string, number])[]) =>
        list
            .slice(0, 5)
            .map(([name, size]) => `${name} ${size}`)
            .join(", ");

    assert.ok(
        total <= LIMIT,
        `Pi Pocket's prompt is ${total} characters, over the budget of ${LIMIT}. Biggest: ${biggest(ours)}. Make it smaller, defer a tool (tool-search.ts), or raise the limit in the change that needs it.`,
    );
    assert.ok(
        sum(fork) <= FORK_LIMIT,
        `pi-talaria's own tools and sections are ${sum(fork)} characters, over their budget of ${FORK_LIMIT}. Biggest: ${biggest(fork)}. Make them smaller, defer a tool, or raise FORK_LIMIT in the change that needs it.`,
    );
});
