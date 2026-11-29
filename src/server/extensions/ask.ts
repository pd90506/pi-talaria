/**
 * Ask: Pi asks you up to 4 questions on a card in the session, each with 2 to 4 answers to tap or one of your own, or puts
 * a decision in front of you on a card that does not wait: your choice comes back as a message.
 */
import { withCancel } from "@earendil-works/chord/context";
import { arr, bool, int, obj, opt, str, union } from "@earendil-works/pi-schema";
import {
    defineDoc,
    defineExtension,
    defineTask,
    defineTool,
    section,
} from "@earendil-works/pi-durable";
import type { AskField, PocketHost } from "../host.ts";
import { literal } from "../tool-schema.ts";

const DESCRIPTION =
    "Ask the person questions on a card, with answers to tap; they can also type their own. " +
    "It waits, maybe for hours, and returns one line per question: `header: answer`.";

const GUIDE = `Use the ask tool when a decision changes the work and only the person can make it: the scope, a behavior choice, or a trade-off. Put all your questions in one call, and the option you recommend first, with "(Recommended)" at the end of its label. Not for a yes or no that a plain sentence covers, or for permission to run tools (the guard asks for that). Never ask the same thing twice.`;

const DECISION_DESCRIPTION =
    "Put one decision in front of the person on a card, with 2 to 4 options and the one you recommend. " +
    "It does not wait: it returns at once, and their choice comes later as a new message. " +
    "close takes the card down once they answered in words (chose: the option's index) or the question no longer stands.";

const DECISION_GUIDE = `Use the decision tool, not ask, when a choice changes the person's goal or is a step that cannot be undone, and they may be away for hours: one question, 2 to 4 options, each with what happens if chosen, and the one you recommend with why. Ask once, and do not repeat the question in your reply. Keep working on the option you recommend while you wait, unless that step cannot be undone; then end your turn. Their pick comes as a message from the card. When they answer in words instead, close the card (decision close, with chose) and go on. Use ask only when you cannot go on at all without the answer.`;

const DECLINED =
    "The person declined to answer. Do not ask again at once; go on with your best judgment, or ask in plain text.";

type Reply = { text: string; answers?: { header: string; question: string; answer: string }[] };

const flat = (text: string) => text.replace(/\s+/g, " ").trim();

const Choice = obj(
    {
        label: str({ minLength: 1, maxLength: 60, description: "1 to 5 words" }),
        description: opt(str({ maxLength: 160, description: "What it means or costs" })),
    },
    { open: true },
);

const Question = obj(
    {
        question: str({
            minLength: 1,
            maxLength: 300,
            description: "Ends with ?",
        }),
        header: str({
            minLength: 1,
            maxLength: 12,
            description: "A short tag, such as Scope",
        }),
        options: arr(Choice, { minItems: 2, maxItems: 4 }),
        multiSelect: opt(bool({ description: "Allow more than one answer" })),
    },
    { open: true },
);

/** One decision card: what it asks, and how it stands. Stored data: never rename a field. */
type DecisionRecord = {
    question: string;
    options: string[];
    recommended: number;
    status: "open" | "answered" | "dismissed" | "closed";
    chosen?: string;
    task?: number;
    at: number;
};

/** The decision cards of a conversation, by id (`d<task>`). Stored data: never rename the kind. */
export const Decisions = defineDoc<{ items: Record<string, DecisionRecord> }>({
    kind: "x.ask.decisions",
    version: 1,
    scope: "conversation",
    history: "latest",
    fork: "initial",
    checkpointWhen: (_value: unknown, _ops: unknown, info: { deltasSinceBase: number }) =>
        info.deltasSinceBase >= 64,
    initial: () => ({ items: {} }),
});

type DecisionInput = {
    id: string;
    /** Whom Pi worked for when it posted the card: the choice goes to the conversation as from them. */
    by?: string;
    question: string;
    reason?: string;
    options: { label: string; consequence: string }[];
    recommended: number;
};

/** The label a card shows for an option: the recommended one says so. */
const labelOf = (input: DecisionInput, at: number): string =>
    at === input.recommended
        ? `${input.options[at]!.label} (Recommended)`
        : input.options[at]!.label;

/** What the conversation gets when the person answers a card: the question, and what they chose. */
function decisionMessage(input: DecisionInput, value: string | undefined): string {
    const labels = input.options.map((_each, at) => labelOf(input, at));
    const at = value === undefined ? -1 : labels.indexOf(value);

    return [
        `Question: ${input.question}`,
        value === undefined
            ? "They dismissed the card without choosing: go on with your best judgment, or ask in plain words."
            : at === -1
              ? `They typed their own answer: "${flat(value)}"`
              : `They chose option ${String(at)}: ${input.options[at]!.label} (${input.options[at]!.consequence})`,
    ].join("\n");
}

export default function createAsk(host: PocketHost) {
    /** The cards waiting in this server, by id: closing one cancels its wait. Memory only: a restart asks again. */
    const waiting = new Map<string, () => void>();

    /** Waits for the person's answer to one card, then sends it to the conversation as a message. */
    const DecisionCard = defineTask<DecisionInput, { phase: "ask" }, null>({
        name: "x.ask.decision",
        version: 1,
        initial: () => ({ phase: "ask" }),
        phases: {
            ask: async (task, runtime, context) => {
                const input = task.input;
                const conversationId = runtime.conversationId;
                const done = () =>
                    runtime.commit(
                        () => ({
                            status: "terminal",
                            outcome: { status: "completed", result: null },
                        }),
                        context,
                    );
                const stored = (await runtime.snapshot(Decisions, conversationId, context))?.items[
                    input.id
                ];

                /** Sends the person's choice to the conversation: once, by its key, also when a restart sends it again. */
                const send = async (value: string | undefined) => {
                    const by = input.by ?? host.requesterOf(conversationId);

                    if (by === undefined || host.inbox === undefined) {
                        return;
                    }

                    try {
                        await host.inbox.deliver(conversationId, {
                            by,
                            via: "decision card",
                            tag: "decision",
                            attributes: { id: input.id },
                            key: `decision:${input.id}`,
                            instructions:
                                "The person answered your decision card in the app: below is the question and what they chose, their own choice. Act on it.",
                            payload: decisionMessage(input, value),
                        });
                    } catch (error) {
                        host.notice(
                            "warning",
                            `The answer to a decision card did not reach Pi: ${error instanceof Error ? error.message : String(error)}. Tell Pi what you chose.`,
                            conversationId,
                        );
                    }
                };

                // Answered before a restart: its message may not have gone yet.
                if (stored?.status === "answered" || stored?.status === "dismissed") {
                    await send(stored.chosen);

                    return done();
                }

                if (stored !== undefined && stored.status !== "open") {
                    return done();
                }

                const { context: inner, cancel } = withCancel(context);
                let closed = false;

                waiting.set(input.id, () => {
                    closed = true;
                    cancel(new Error("The card was closed."));
                });

                let answer: Awaited<ReturnType<PocketHost["ask"]>> | undefined;

                try {
                    answer = await host.ask(
                        {
                            conversationId,
                            id: `decision:${input.id}`,
                            taskId: runtime.taskId,
                            title: "Decide",
                            ...(input.reason === undefined
                                ? {}
                                : { text: `Recommended: ${input.reason}` }),
                            fields: [
                                {
                                    name: "choice",
                                    label: input.question,
                                    header: "Decision",
                                    choices: input.options.map((each, at) => ({
                                        label: labelOf(input, at),
                                        description: each.consequence,
                                    })),
                                    other: true,
                                    placeholder: "Or answer in your own words",
                                },
                            ],
                        },
                        inner,
                    );
                } catch (error) {
                    if (!closed) {
                        throw error;
                    }
                } finally {
                    waiting.delete(input.id);
                }

                if (answer === undefined) {
                    // Closed by Pi: nothing to send.
                    return done();
                }

                const value = answer.answered ? answer.values.choice : undefined;
                let kept = false;

                await runtime.commit(async (tx) => {
                    const doc = await tx.doc(Decisions, conversationId);
                    const item = doc.items[input.id];

                    if (item === undefined || item.status !== "open") {
                        return undefined;
                    }

                    item.status = value === undefined ? "dismissed" : "answered";

                    if (value !== undefined) {
                        item.chosen = flat(value).slice(0, 300);
                    }

                    kept = true;

                    return undefined;
                }, context);

                if (kept) {
                    await send(value === undefined ? undefined : flat(value).slice(0, 300));
                }

                return done();
            },
        },
        abort: (_task, runtime, context) =>
            runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context),
    });

    const decision = defineTool({
        name: "decision",
        description: DECISION_DESCRIPTION,
        parameters: obj(
            {
                action: opt(
                    union([literal("ask"), literal("close")], {
                        description: "ask (default): post a card; close: take one down",
                    }),
                ),
                question: opt(
                    str({ maxLength: 300, description: "ask: the question, verb first" }),
                ),
                options: opt(
                    arr(
                        obj(
                            {
                                label: str({
                                    minLength: 1,
                                    maxLength: 40,
                                    description: "A few words",
                                }),
                                consequence: str({
                                    minLength: 1,
                                    maxLength: 160,
                                    description: "One line: what happens if it is chosen",
                                }),
                            },
                            { open: true },
                        ),
                        { minItems: 2, maxItems: 4 },
                    ),
                ),
                recommended: opt(
                    int({
                        minimum: 0,
                        maximum: 3,
                        description: "ask: the index of the option you recommend",
                    }),
                ),
                reason: opt(str({ maxLength: 200, description: "ask: why you recommend it" })),
                id: opt(str({ description: "close: the card's id, from ask" })),
                chose: opt(
                    int({
                        minimum: 0,
                        maximum: 3,
                        description:
                            "close: the option the person's words picked; left out: withdraw the card",
                    }),
                ),
            },
            { open: true },
        ),
        // A replayed ask finds the card it made in its memo, and a close is the same again.
        replay: "safe",
        execute: async (args, api, context) => {
            const agent = await api.agent(context);

            if (agent.instructions?.startsWith('You are the subagent "')) {
                throw new Error(
                    "A subagent cannot ask the person: put the decision in your report.",
                );
            }

            const conversationId = api.conversationId;
            const reply = (text: string) => ({ output: [{ type: "text" as const, text }] });

            if (args.action === "close") {
                const { id, chose } = args;

                if (id === undefined) {
                    throw new Error("close needs the card's id, from ask.");
                }

                const text = await api.commit(async (tx) => {
                    const doc = await tx.doc(Decisions, conversationId);
                    const item = doc.items[id];

                    if (item === undefined) {
                        throw new Error(`No decision card ${id} here.`);
                    }

                    if (item.status !== "open") {
                        return `Card ${id} is already ${item.status}${item.chosen === undefined ? "" : `: ${item.chosen}`}.`;
                    }

                    if (chose !== undefined && chose >= item.options.length) {
                        throw new Error(
                            `chose is an index from 0 to ${String(item.options.length - 1)}.`,
                        );
                    }

                    item.status = "closed";

                    if (chose !== undefined) {
                        item.chosen = item.options[chose]!;
                    }

                    return chose === undefined
                        ? `Card ${id} is withdrawn.`
                        : `Card ${id} is closed with ${item.options[chose]!}.`;
                }, context);

                // Takes the card off the screen: its wait ends with nothing to send.
                waiting.get(id)?.();

                return reply(text);
            }

            const question = flat(args.question ?? "");
            const options = (args.options ?? []).map((each) => ({
                label: flat(each.label),
                consequence: flat(each.consequence),
            }));
            const recommended = args.recommended ?? 0;

            if (question === "" || options.length < 2) {
                throw new Error("ask needs a question and 2 to 4 options.");
            }

            if (recommended >= options.length) {
                throw new Error(`recommended is an index from 0 to ${String(options.length - 1)}.`);
            }

            if (new Set(options.map((each) => each.label)).size !== options.length) {
                throw new Error("Two options have the same label.");
            }

            const made = await api.memo<string>("x.ask.decision", context);
            const id =
                made ??
                (await api.memo<string>(
                    "x.ask.decision",
                    await api.commit(async (tx) => {
                        const doc = await tx.doc(Decisions, conversationId);
                        const open = Object.values(doc.items).filter(
                            (each) => each.status === "open",
                        );

                        if (open.length >= 4) {
                            throw new Error(
                                "Four decision cards are open here already: close one first (decision close).",
                            );
                        }

                        const n = Object.keys(doc.items).length + 1;
                        const key = `d${String(n)}`;
                        const reason = args.reason === undefined ? undefined : flat(args.reason);
                        const by = host.requesterOf(conversationId);
                        const task = await tx.createTask(
                            DecisionCard,
                            {
                                id: key,
                                ...(by === undefined ? {} : { by }),
                                question,
                                ...(reason === undefined || reason === "" ? {} : { reason }),
                                options,
                                recommended,
                            },
                            {
                                ownership: { kind: "conversation" },
                                background: true,
                                conversationId,
                            },
                        );

                        doc.items[key] = {
                            question,
                            options: options.map((each) => each.label),
                            recommended,
                            status: "open",
                            task: Number(task),
                            at: Date.now(),
                        };

                        return key;
                    }, context),
                    context,
                ));

            return reply(
                `Decision card ${id} is up. Do not repeat the question in your reply. Keep working on option ${String(recommended)} (${options[recommended]!.label}) unless that step cannot be undone; then end your turn. The person's choice comes as a message from the card. If they answer in words instead, call decision close with id ${id} and chose.`,
            );
        },
    });

    const ask = defineTool({
        name: "ask",
        description: DESCRIPTION,
        parameters: obj(
            {
                questions: arr(Question, { minItems: 1, maxItems: 4 }),
            },
            { open: true },
        ),
        // The card's id comes from the call: after a restart, the same card asks again unless the memo has the answer.
        replay: "safe",
        execute: async (args, api, context) => {
            // Nobody reads a subagent's chat; a subagent started before `subagents.ts` hid `ask` still has it.
            const agent = await api.agent(context);

            if (agent.instructions?.startsWith('You are the subagent "')) {
                throw new Error(
                    "A subagent cannot ask the person: put the question in your report.",
                );
            }

            const questions = args.questions.map((each) => ({
                question: flat(each.question),
                header: flat(each.header),
                options: each.options.map((option) => ({
                    label: flat(option.label),
                    ...(option.description === undefined || flat(option.description) === ""
                        ? {}
                        : { description: flat(option.description) }),
                })),
                multiple: each.multiSelect === true,
            }));
            let reply = await api.memo<Reply>("pocket.ask", context);

            if (reply === undefined) {
                const fields: AskField[] = questions.map((each, at) => ({
                    name: `q${at + 1}`,
                    label: each.question,
                    header: each.header,
                    choices: each.options,
                    ...(each.multiple ? { multiple: true } : {}),
                    other: true,
                    placeholder: "Or type your own answer",
                }));
                const answer = await host.ask(
                    {
                        conversationId: api.conversationId,
                        id: `${api.taskId}:${api.callId}`,
                        taskId: api.taskId,
                        callId: api.callId,
                        title: "Pi asks",
                        fields,
                    },
                    context,
                );
                const answers = answer.answered
                    ? questions.map((each, at) => {
                          const value = answer.values[`q${at + 1}`] ?? "";
                          const labels = each.options.map((option) => option.label);
                          const picked = each.multiple ? value.split("\n") : [value];

                          return {
                              header: each.header,
                              question: each.question,
                              answer:
                                  picked.every((label) => labels.includes(label)) &&
                                  new Set(picked).size === picked.length
                                      ? picked.join("; ")
                                      : `Other: "${flat(value)}"`,
                          };
                      })
                    : undefined;

                reply = await api.memo<Reply>(
                    "pocket.ask",
                    answers === undefined
                        ? { text: DECLINED }
                        : {
                              text: answers
                                  .map((each) => `${each.header}: ${each.answer}`)
                                  .join("\n"),
                              answers,
                          },
                    context,
                );
            }

            return {
                output: [{ type: "text" as const, text: reply.text }],
                ...(reply.answers === undefined ? {} : { details: { answers: reply.answers } }),
            };
        },
    });

    return defineExtension({
        name: "pocket-ask",
        // Asking only waits for the person: plan mode lets it run (`plan.ts` trusts no built-in's hint, so it lists it).
        tools: [
            Object.assign(ask, { annotations: { readOnlyHint: true } }),
            Object.assign(decision, { annotations: { readOnlyHint: true } }),
        ],
        tasks: [DecisionCard],
        sections: [section("ask", () => GUIDE), section("decision", () => DECISION_GUIDE)],
    });
}
