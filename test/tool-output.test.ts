// Tool results too long for the model (`tool-output.ts`): the whole text goes to a file in the conversation's folder,
// the model gets its start and the path; bash's own spill file moves there too; old files are pruned.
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
} from "./helpers.ts";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { FauxResponseStep } from "@earendil-works/pi-ai";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";
import type { ConversationId, ToolExecutionResult, ToolHookCall } from "@earendil-works/pi-durable";
import {
    KEEP_MS,
    PREVIEW_BYTES,
    preview,
    SPILL_BYTES,
    ToolOutputs,
} from "../src/server/tool-output.ts";

const id = 7 as unknown as ConversationId;
const call = (name: string, parent?: boolean): ToolHookCall =>
    ({
        type: "toolCall",
        id: "call-1",
        name,
        arguments: {},
        ...(parent ? { parent: { taskId: "t", callId: "c" } } : {}),
    }) as unknown as ToolHookCall;
const textOf = (result: ToolExecutionResult) =>
    (result.output ?? []).flatMap((item) => (item.type === "text" ? [item.text] : [])).join("");

test("a result past the limits is saved whole, with values hidden, and the model gets its start and the path", async () => {
    const outputs = new ToolOutputs(join(root, "spill-unit"), (text) =>
        text.replaceAll("SECRET", "[secret]"),
    );
    const long = Array.from({ length: 5000 }, (_, i) => `line ${i} SECRET`).join("\n");
    const result: ToolExecutionResult = {
        output: [
            { type: "text", text: long },
            { type: "image", data: "aGk=", mimeType: "image/png" },
        ],
    };
    const spilled = await outputs.spill(call("browser"), result, id);

    assert.ok(spilled !== undefined);
    const shown = textOf(spilled);
    const path = /Full output saved to: (\S+)/.exec(shown)?.[1];

    assert.ok(path !== undefined, shown.slice(0, 300));
    assert.ok(path.startsWith(outputs.folder(id)));
    assert.ok(path.endsWith(".md"));
    assert.ok(shown.includes("line 0 SECRET"), "the preview is the start");
    assert.ok(!shown.includes("line 4999"));
    assert.ok(Buffer.byteLength(shown) < PREVIEW_BYTES + 1000);
    assert.equal(spilled.output?.at(-1)?.type, "image", "images stay");
    const saved = readFileSync(path, "utf8");

    assert.ok(saved.includes("line 4999 [secret]"));
    assert.ok(!saved.includes("SECRET"));
});

test("a result within the limits, a codemode script's own result, and a script's nested call are left alone", async () => {
    const outputs = new ToolOutputs(join(root, "spill-alone"));
    const short: ToolExecutionResult = { output: [{ type: "text", text: "short" }] };
    const big: ToolExecutionResult = {
        output: [{ type: "text", text: "x".repeat(SPILL_BYTES + 10) }],
    };

    assert.equal(await outputs.spill(call("read"), short, id), undefined);
    assert.equal(await outputs.spill(call("read", true), big, id), undefined);
    assert.equal(await outputs.spill(call("codemode"), big, id), undefined);
    assert.ok(!existsSync(outputs.folder(id)));
});

test("bash's temporary spill file moves to the conversation's folder; the output stays the same object", async () => {
    const outputs = new ToolOutputs(join(root, "spill-move"), (text) =>
        text.replaceAll("SECRET", "[secret]"),
    );
    const folder = mkdtempSync(join(tmpdir(), "tmp-"));
    const from = join(folder, "pi-output-abc.log");

    writeFileSync(from, "all of it SECRET\n");
    const output = [{ type: "text" as const, text: "the tail" }];
    const result: ToolExecutionResult = {
        output,
        structuredOutput: { output: "the tail", fullOutputPath: from },
        diagnostics: [{ severity: "info", code: "full_output", message: `Full output: ${from}` }],
    };
    const moved = await outputs.spill(call("bash"), result, id);

    assert.ok(moved !== undefined);
    assert.equal(moved.output, output);
    const message = moved.diagnostics![0]!.message;
    const to = /Full output saved to: (\S+)/.exec(message)?.[1];

    assert.ok(to !== undefined && to.startsWith(outputs.folder(id)), message);
    assert.equal(readFileSync(to, "utf8"), "all of it [secret]\n");
    assert.ok(!existsSync(from));
    assert.ok(!existsSync(folder), "the empty temporary folder goes too");
    assert.equal((moved.structuredOutput as { fullOutputPath: string }).fullOutputPath, to);
});

test("prune removes saved results older than the keep time", async () => {
    const outputs = new ToolOutputs(join(root, "spill-prune"));
    const old = await outputs.save(id, "browser", "old");
    const fresh = await outputs.save(id, "browser", "fresh");
    const past = (Date.now() - KEEP_MS - 60_000) / 1000;

    utimesSync(old, past, past);
    await outputs.prune();
    assert.ok(!existsSync(old));
    assert.ok(existsSync(fresh));
});

test("preview cuts at a line end, or inside one long line", () => {
    assert.equal(preview("a\nb\n"), "a\nb");
    assert.equal(Buffer.byteLength(preview("é".repeat(PREVIEW_BYTES))), PREVIEW_BYTES);
});

describeApp();

function describeApp() {
    let app: App;
    const dataDir = join(root, "spill-app");

    const route: FauxResponseStep = (request) => {
        const { role, text } = lastText(request as never);

        if (role === "toolResult") {
            return fauxAssistantMessage([fauxText(`ok: ${text}`)]);
        }

        return fauxAssistantMessage([fauxToolCall("bash", { command: text })], {
            stopReason: "toolUse",
        });
    };

    before(async () => {
        app = await openApp(scriptedModel(route), dataDir);
    });

    after(async () => {
        await app?.close();
        cleanUp();
    });

    test("in the app, a long bash output's full text is in the session's folder", async () => {
        const session = await newSession(app);

        await app.commands.submit(session, owner(app), {
            text: "seq 1 20000",
            requestId: crypto.randomUUID(),
        });
        let stored = "";

        await until(async () => {
            stored = JSON.stringify(await app.transcripts.allEntries(session, true));

            return stored.includes("ok: ");
        }, "the answer");
        const path = /Full output saved to: ([^\s"\\]+)/.exec(stored)?.[1];

        assert.ok(path !== undefined, stored.slice(-2000));
        assert.ok(path.startsWith(app.toolOutputs.folder(session)));
        assert.ok(readFileSync(path, "utf8").includes("\n20000"));
    });
}
