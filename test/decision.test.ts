import { cleanUp, lastText, newSession, openApp, owner, scriptedModel, until } from "./helpers.ts";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";

const card = {
    question: "Which database should the app use?",
    options: [
        { label: "Postgres", consequence: "One server to run" },
        { label: "SQLite", consequence: "A file next to the app" },
    ],
    recommended: 1,
    reason: "Nothing else to run",
};
const app = await openApp(
    scriptedModel((request) => {
        const { role, text } = lastText(request as never);

        if (role === "user" && text.endsWith("decide")) {
            return fauxAssistantMessage([fauxToolCall("decision", card)], {
                stopReason: "toolUse",
            });
        }

        if (role === "user" && text.endsWith("withdraw")) {
            return fauxAssistantMessage(
                [fauxToolCall("decision", { action: "close", id: "d1", chose: 0 })],
                { stopReason: "toolUse" },
            );
        }

        return fauxAssistantMessage([fauxText(`ok: ${text}`)]);
    }),
);
const stored = async (id: number) =>
    JSON.stringify(await app.transcripts.allEntries(id as never, true));

after(async () => {
    await app.close();
    cleanUp();
});

test("a decision card does not wait: the run goes on, and the choice comes as a message", async () => {
    const id = await newSession(app);

    await app.commands.submit(id, owner(app), { text: "please decide", requestId: "d-1" });
    await until(() => app.approvals.forConversation(id).length === 1, "the card");
    // The tool returned at once: the model answered its result while the card still waits.
    await until(async () => (await stored(id)).includes("ok: Decision card d1 is up"), "the run");

    const [waiting] = app.approvals.forConversation(id);

    assert.equal(waiting!.form?.title, "Decide");
    assert.deepEqual(
        waiting!.form?.fields[0]?.choices?.map((each) => each.label),
        ["Postgres", "SQLite (Recommended)"],
    );
    await app.answerApproval(waiting!.id, true, owner(app), { choice: "Postgres" });
    await until(
        async () => (await stored(id)).includes("They chose option 0: Postgres"),
        "the choice",
    );
    assert.equal(app.approvals.forConversation(id).length, 0);
});

test("close takes a card down, and nothing comes from it later", async () => {
    const id = await newSession(app);

    await app.commands.submit(id, owner(app), { text: "please decide", requestId: "d-2" });
    await until(() => app.approvals.forConversation(id).length === 1, "the card");
    await until(async () => (await stored(id)).includes("ok: Decision card d1 is up"), "the run");
    await app.commands.submit(id, owner(app), { text: "now withdraw", requestId: "d-3" });
    await until(
        async () => (await stored(id)).includes("ok: Card d1 is closed with Postgres"),
        "close",
    );
    await until(() => app.approvals.forConversation(id).length === 0, "the card gone");
    assert.doesNotMatch(await stored(id), /They chose/);
});
