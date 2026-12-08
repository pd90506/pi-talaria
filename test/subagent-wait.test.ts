// `subagent` with `wait`: the call returns the subagent's answer as its result, and no report comes later; several
// spawned in one round wait together.
import {
    type App,
    cleanUp,
    context,
    lastText,
    loadTools,
    modelTexts,
    newSession,
    offerSubagents,
    openApp,
    root,
    say,
    scriptedModel,
    until,
} from "./helpers.ts";
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { FauxResponseStep } from "@earendil-works/pi-ai";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";
import { SubagentsDoc } from "../src/server/docs.ts";

const route: FauxResponseStep = (request) => {
    const all = JSON.stringify((request as { messages: unknown[] }).messages);
    const { role, text } = lastText(request as never);
    const subagent = /You are the subagent \\"([^\\]+)\\"/.exec(all)?.[1];

    if (subagent !== undefined) {
        return role === "toolResult"
            ? fauxAssistantMessage([fauxText(`found by ${subagent}`)])
            : fauxAssistantMessage([fauxToolCall("bash", { command: "sleep 0.8" })], {
                  stopReason: "toolUse",
              });
    }

    const spawn = /^wait for (.+)$/.exec(text);

    if (role === "user" && spawn !== null) {
        return fauxAssistantMessage(
            spawn[1]!.split(" ").map((name) =>
                fauxToolCall("subagent", {
                    action: "spawn",
                    name,
                    message: "Find it.",
                    wait: true,
                }),
            ),
            { stopReason: "toolUse" },
        );
    }

    if (role === "user" && text === "explore it") {
        return fauxAssistantMessage(
            [fauxToolCall("explore", { question: "Where is the parser?" })],
            { stopReason: "toolUse" },
        );
    }

    return fauxAssistantMessage([fauxText(role === "toolResult" ? "got it" : "noted")]);
};

let app: App;

before(async () => {
    app = await openApp(scriptedModel(route), join(root, "subagent-wait-data"));
    offerSubagents(app);
});
after(async () => {
    await app?.close();
    cleanUp();
});

test("wait returns each answer as its call's result, and no report comes later", async () => {
    const id = await newSession(app);

    await say(app, id, "wait for alpha beta");
    await until(() => !app.isBusy(id), "the run to end");

    const texts = await modelTexts(app, id);
    const results = texts.filter((text) =>
        /answered, no reply needed\] <subagent-report>(?:\\n|\n)found by/.test(text),
    );

    assert.equal(results.length, 2);
    assert.ok(results.some((text) => text.includes("found by alpha")));
    assert.ok(results.some((text) => text.includes("found by beta")));
    assert.ok(texts.some((text) => text.includes("got it")));

    // Nothing waits to go, and no report comes as a message of its own.
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    const state = await app.harness.snapshot(SubagentsDoc, id, context);

    assert.equal(state?.outbox?.length ?? 0, 0);
    assert.deepEqual(state?.waited ?? {}, {});
    assert.equal(
        (await modelTexts(app, id)).filter((text) => text.includes("answered, no reply needed"))
            .length,
        2,
    );
    assert.ok(!app.isBusy(id));
});

test("explore: a read-only helper answers the question, and only its answer comes back", async () => {
    const id = await newSession(app);

    await loadTools(app, id, "explore");
    await say(app, id, "explore it");
    await until(() => !app.isBusy(id), "the run to end");

    const texts = await modelTexts(app, id);

    assert.ok(
        texts.some((text) =>
            /answered, no reply needed\] <subagent-report>(?:\\n|\n)found by explore-/.test(text),
        ),
    );

    const state = await app.harness.snapshot(SubagentsDoc, id, context);
    const [name, record] = Object.entries(state!.agents)[0]!;

    assert.match(name, /^explore-/);
    const tools = (await (await app.conversation(record.conversationId)).agent(context)).tools.map(
        (tool) => tool.name,
    );

    assert.ok(tools.includes("read"));
    assert.ok(!tools.includes("edit"));
    assert.ok(!tools.includes("write"));
    assert.ok(!tools.includes("explore"));
    assert.equal(state?.outbox?.length ?? 0, 0);
});
