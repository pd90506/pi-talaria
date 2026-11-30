// A linked session's run end is its report only when it has finished: one that stops to wait for its subagents sends
// nothing until their reports wake it and that run ends. (A quiet end: talaria-projects.test.ts.)
import {
    type App,
    cleanUp,
    lastText,
    loadTools,
    modelTexts,
    newSession,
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
import type { ConversationId } from "@earendil-works/pi-durable";

const route: FauxResponseStep = (request) => {
    const all = JSON.stringify((request as { messages: unknown[] }).messages);
    const { role, text } = lastText(request as never);

    if (/You are the subagent/.test(all)) {
        return role === "toolResult"
            ? fauxAssistantMessage([fauxText("the cause is in parse.ts")])
            : fauxAssistantMessage([fauxToolCall("bash", { command: "sleep 1.5" })], {
                  stopReason: "toolUse",
              });
    }

    // The linked session: spawn a helper and stop to wait, then answer once its report comes.
    if (/^<linked-session-message>/.test(text) || text.includes("delegate the search")) {
        return fauxAssistantMessage(
            [fauxToolCall("subagent", { action: "spawn", name: "finder", message: "Find it." })],
            { stopReason: "toolUse" },
        );
    }

    if (role === "toolResult" && all.includes("Started finder")) {
        if (!/finder answered/.test(all)) {
            return fauxAssistantMessage([fauxText("waiting for finder")]);
        }
    }

    if (/finder answered/.test(text)) {
        return fauxAssistantMessage([fauxText("all done: the cause is in parse.ts")]);
    }

    return fauxAssistantMessage([fauxText(`echo: ${text}`)]);
};

let app: App;

before(async () => {
    app = await openApp(scriptedModel(route), join(root, "linked-hold-data"));
});
after(async () => {
    await app?.close();
    cleanUp();
});

const finished = /Linked session \S+ finished its run/;
const reports = async (id: ConversationId) =>
    (await modelTexts(app, id)).filter((text) => text.startsWith('"') && finished.test(text));

test("a linked session that stops to wait for its subagents reports once, after they answer", async () => {
    const lead = await newSession(app);

    await say(app, lead, "hello");
    // The linked session starts with the lead's tools.
    await loadTools(app, lead, "subagent");

    const { session } = await app.linkedSessions.start(
        lead,
        { title: "Linked", message: "delegate the search" },
        crypto.randomUUID(),
    );
    const target = session as unknown as ConversationId;

    // Its first run ends while finder works: no report yet.
    await until(
        async () =>
            (await modelTexts(app, target)).some((text) => text.includes("waiting for finder")),
        "the first run's end",
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal((await reports(lead)).length, 0);

    // finder's report wakes it; the end of that run is the report, and the only one.
    await until(async () => (await reports(lead)).length === 1, "the report");
    assert.match((await reports(lead))[0]!, /all done: the cause is in parse\.ts/);
    await until(() => !app.isBusy(lead) && !app.isBusy(target), "everyone to settle");
    assert.equal((await reports(lead)).length, 1);
});
