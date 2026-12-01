// How the transcript reads a conversation (web/turns.js): Pi's answers as runs of words and groups of calls, and which
// calls can still run.
import assert from "node:assert/strict";
import { test } from "node:test";

type Block =
    | { type: "text"; text: string }
    | { type: "thinking"; text: string }
    | { type: "toolCall"; id: string; name: string; args: Record<string, unknown> };
type Entry = { id?: number; kind: string; blocks?: Block[]; stopReason?: string; text?: string };
type Step = { block: Block; entry?: Entry; streaming: boolean; canRun: boolean };
type Item = {
    type: "row" | "activity" | "reply" | "mark" | "inline";
    key: string | number;
    entry?: Entry;
    steps?: Step[];
    before?: Step[];
    anchors?: number[];
    anchor?: boolean;
    end?: boolean;
    step?: Step;
};
type Items = Item[] & { state: unknown };
type Turns = {
    itemsOf: (
        rows: Entry[],
        partial: Entry | null,
        options?: { prefix?: string; from?: unknown; talk?: boolean; cards?: Set<string> },
    ) => Items;
    setCallCard: (card: (tool: string, args: Record<string, unknown>) => unknown) => void;
    newestCards: (entries: Entry[]) => Set<string>;
    withoutHeard: (rows: Entry[]) => Entry[];
    heardOf: (entry: Entry) => { address: string; kind: string; text: string } | null;
};

// A plain ES module of the web app's: a path the type checker does not follow, as it has no types of its own.
const turns = (await import(new URL("../web/turns.js", import.meta.url).href)) as Turns;

const call = (id: string, name = "bash", args: Record<string, unknown> = {}): Block => ({
    type: "toolCall",
    id,
    name,
    args,
});
const said = (text: string): Block => ({ type: "text", text });
const thought: Block = { type: "thinking", text: "hmm" };
const user = (id: number): Entry => ({ id, kind: "user", text: "do it" });
const answer = (id: number, blocks: Block[], stopReason = "toolUse"): Entry => ({
    id,
    kind: "assistant",
    blocks,
    stopReason,
});
const shape = (items: Items) =>
    items.map((item) =>
        item.type === "activity"
            ? `${item.key}[${item.steps!.length}${item.before?.length ? `+${item.before.length}` : ""}]`
            : item.key,
    );
/** The tool of that name before 0.28: its calls are still in old sessions. */
const INLINE = "artifact_inline";

test("Pi's calls across answers fold into one group, and words end it", () => {
    const rows = [
        user(1),
        answer(2, [thought, call("a", "grep")]),
        answer(3, [call("b", "read", { path: "x" })]),
        answer(4, [said("Found it.")], "stop"),
        user(5),
        answer(6, [call("c"), said("  "), call("d")]),
        answer(7, [said("Done.")], "stop"),
    ];

    assert.deepEqual(shape(turns.itemsOf(rows, null)), [
        1,
        "a1:0[3]",
        "r1:0",
        5,
        // A blank text block between calls does not split them.
        "a5:0[2]",
        "r5:0",
    ]);
});

test("only the newest answer that asked for tools has calls that can still run", () => {
    const rows = [user(1), answer(2, [call("a")], "aborted"), user(3), answer(4, [call("b")])];
    const items = turns.itemsOf(rows, null);
    const steps = items.filter((item) => item.type === "activity").flatMap((item) => item.steps!);

    assert.deepEqual(
        steps.map((step) => step.canRun),
        [false, true],
    );
    // Once the next answer is being written, the calls before it are done.
    const writing = turns.itemsOf(rows, { kind: "assistant", blocks: [call("c")] });

    assert.deepEqual(
        writing
            .filter((item) => item.type === "activity")
            .flatMap((item) => item.steps!.map((step) => step.canRun)),
        [false, false, true],
    );
});

test("an artifact_inline call is its own item between the words and the steps around it", () => {
    const rows = [
        user(1),
        answer(2, [call("a", "grep"), said("Here:"), call("page", INLINE), call("b", "read")]),
        answer(3, [said("Try it.")], "stop"),
    ];
    const items = turns.itemsOf(rows, null);

    assert.deepEqual(
        items.map((item) => item.type),
        ["row", "activity", "reply", "inline", "activity", "reply"],
    );
    assert.equal(items[3]!.key, "ipage", "named by its call, as a streamed one is");
    assert.equal(items[3]!.step!.entry, rows[1], "its entry, for a stored call");
    assert.equal(items[3]!.step!.canRun, false);
    // Streaming, the same call keeps its key.
    const writing = turns.itemsOf(rows.slice(0, 1), {
        kind: "assistant",
        blocks: [said("Here:"), call("page", INLINE)],
    });

    assert.equal(writing.at(-1)!.key, "ipage");
    assert.equal(writing.at(-1)!.step!.entry, undefined);
});

test("an artifact call with inline: true is an inline item, as artifact_inline was; without it, a step", () => {
    const page = (id: string, args: Record<string, unknown>) => call(id, "artifact", args);
    const rows = [
        user(1),
        answer(2, [said("Here:"), page("new", { inline: true }), page("plain", { id: "a" })]),
        answer(3, [said("Try it.")], "stop"),
    ];
    const items = turns.itemsOf(rows, null);

    assert.deepEqual(
        items.map((item) => item.type),
        ["row", "reply", "inline", "activity", "reply"],
    );
    assert.equal(items[2]!.key, "inew");
    // Streaming, the same call is a card as soon as its arguments say so.
    const writing = turns.itemsOf(rows.slice(0, 1), {
        kind: "assistant",
        blocks: [said("Here:"), page("new", { inline: true })],
    });

    assert.equal(writing.at(-1)!.type, "inline");
});

test("a jump to an answer lands on its words, or on its card when it has none", () => {
    const talking = turns.itemsOf(
        [user(1), answer(2, [call("p", INLINE), said("Hi")], "stop")],
        null,
    );
    const silent = turns.itemsOf([user(1), answer(2, [call("p", INLINE)])], null);

    assert.deepEqual(talking[1]!.anchors, [], "the words take it");
    assert.equal(talking[2]!.anchor, true);
    assert.deepEqual(silent[1]!.anchors, [2]);
});

test("two inline calls with one id get keys of their own", () => {
    const items = turns.itemsOf(
        [user(1), answer(2, [call("same", INLINE), call("same", INLINE)])],
        null,
    );
    const keys = items.filter((item) => item.type === "inline").map((item) => item.key);

    assert.equal(keys.length, 2);
    assert.equal(new Set(keys).size, 2);
});

test("a module's card shows at the newest call of its kind; the calls before stay steps in their groups", () => {
    turns.setCallCard((tool, args) =>
        tool === "project_thread" && args.action === "checklist"
            ? { key: "checklist", Card: () => null }
            : undefined,
    );

    try {
        const list = (id: string) => call(id, "project_thread", { action: "checklist", text: id });
        const rows = [
            user(1),
            answer(2, [list("first"), call("a")]),
            answer(3, [said("Working.")], "stop"),
            user(4),
            answer(5, [call("b"), list("second")]),
            answer(6, [said("Done.")], "stop"),
        ];

        assert.deepEqual(shape(turns.itemsOf(rows, null)), [
            1,
            "a1:0[2]",
            "r1:0",
            4,
            "a4:0[1]",
            "isecond",
            "r4:0",
        ]);
        assert.deepEqual([...turns.newestCards(rows)], ["second"]);
        // Given the newest of all the entries, rows without it show no card.
        assert.deepEqual(
            shape(turns.itemsOf(rows.slice(0, 3), null, { cards: new Set(["second"]) })),
            [1, "a1:0[2]", "r1:0"],
        );
    } finally {
        turns.setCallCard(() => undefined);
    }
});

test("a coordinator's chat leaves out what it heard from a thread and let pass", () => {
    const heard = (id: number, kind: string, words: string): Entry => ({
        id,
        kind: "user",
        text: `[via linked session session-1] The person wrote to thread session-1, there.\n<thread-activity kind="${kind}">\n${words}\n</thread-activity>`,
    });
    const quiet = (id: number): Entry => ({
        id,
        kind: "assistant",
        stopReason: "toolUse",
        blocks: [
            { type: "thinking", text: "nothing for me" },
            { type: "toolCall", id: `q${id}`, name: "project_thread", args: { action: "quiet" } },
        ],
    });
    const person: Entry = { id: 1, kind: "user", text: "hello" };
    const answer: Entry = {
        id: 2,
        kind: "assistant",
        stopReason: "stop",
        blocks: [{ type: "text", text: "Hi." }],
    };

    assert.deepEqual(turns.heardOf(heard(3, "person", "a\nb")), {
        address: "session-1",
        kind: "person",
        text: "a\nb",
    });
    assert.equal(turns.heardOf(person), null);
    // Someone typing the fence themselves has no [via linked session …] label.
    assert.equal(
        turns.heardOf({
            id: 9,
            kind: "user",
            text: '<thread-activity kind="person">\nx\n</thread-activity>',
        }),
        null,
    );

    // Let pass (a quiet turn), or not answered yet: out, with its quiet turn.
    const rows = [
        person,
        answer,
        heard(3, "person", "q"),
        quiet(4),
        heard(5, "answer", "a"),
        quiet(6),
    ];

    assert.deepEqual(
        turns.withoutHeard(rows).map((each) => each.id),
        [1, 2],
    );
    assert.deepEqual(
        turns.withoutHeard([person, heard(3, "person", "q")]).map((each) => each.id),
        [1],
    );

    // The coordinator acted on it: it stays, with what it did.
    const acted: Entry = {
        id: 4,
        kind: "assistant",
        stopReason: "toolUse",
        blocks: [{ type: "toolCall", id: "s", name: "project_thread", args: { action: "start" } }],
    };

    assert.deepEqual(
        turns.withoutHeard([person, heard(3, "person", "q"), acted]).map((each) => each.id),
        [1, 3, 4],
    );
    // Nothing heard: the same list.
    const plain = rows.slice(0, 2);

    assert.equal(turns.withoutHeard(plain), plain);
});
