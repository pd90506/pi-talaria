// What the server tests share: an isolated Pi install and data folder, a scripted model, and small helpers. Import
// this before anything from src/: it points Pi's config at a temporary folder first.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { FauxResponseStep } from "@earendil-works/pi-ai";
import { fauxAssistantMessage, fauxProvider, fauxText } from "@earendil-works/pi-ai/providers/faux";
import { type ConversationId, UsageDoc } from "@earendil-works/pi-durable";
import type { Attachment } from "../src/server/commands.ts";
import type { User } from "../src/server/config.ts";
import type { LimitTuning } from "../src/server/limit-gate.ts";
import type { Client } from "../src/server/room.ts";
import { tempBase } from "./temp-base.ts";

export const context = BACKGROUND_CONTEXT;

export const root = realpathSync(mkdtempSync(join(tempBase(), "pi-pocket-test-")));
/**
 * A loopback address of its own for a test's server, apart from other tests' `127.0.0.1`. macOS answers only on
 * `127.0.0.1`: a listen on `127.0.0.2` fails there.
 */
export const loopback = process.platform === "darwin" ? "127.0.0.1" : "127.0.0.2";
// Isolate from the real Pi install: its auth, settings, and skills.
process.env.PI_CODING_AGENT_DIR = join(root, "agent");
// And from the real data folder, for code that reads its default rather than the app's own `dataDir`.
process.env.PI_POCKET_DIR = join(root, "pocket");
mkdirSync(process.env.PI_CODING_AGENT_DIR, { recursive: true });

// And from the machine's own provider credentials: an AWS key, say, makes Pi offer every Bedrock model.
for (const name of Object.keys(process.env)) {
    if (/^(AWS|ANTHROPIC|AZURE|GOOGLE|GEMINI|VERTEX)_|_(API_KEY|TOKEN)$/.test(name)) {
        delete process.env[name];
    }
}

/** The folder test sessions work in. */
export const work = join(root, "work");
mkdirSync(work);
/** The home folder the app finds `~/.agents/skills` in, for the same isolation. */
export const home = join(root, "home");
mkdirSync(home);

const { PocketApp } = await import("../src/server/app.ts");

export type App = Awaited<ReturnType<typeof PocketApp.open>>;

/** The text of the newest message a model request carries, and who sent it. */
export function lastText(context: { messages: readonly { role: string; content: unknown }[] }): {
    role: string;
    text: string;
} {
    // A project's note on a message (talaria-project) is not what the scripts answer: the message before it is.
    const last = context.messages.findLast(
        (message) =>
            message.role !== "system" &&
            !/^\[\{"type":"text","text":"Note from extension talaria-project:/.test(
                JSON.stringify(message.content),
            ),
    )!;
    const content =
        typeof last.content === "string"
            ? [{ type: "text", text: last.content }]
            : (last.content as { type: string; text?: string }[]);

    return {
        role: last.role,
        text: content.flatMap((part) => (part.type === "text" ? [part.text ?? ""] : [])).join(""),
    };
}

/** Echoes the last message: enough for tests that do not care what Pi says. */
export const echo: FauxResponseStep = (context) =>
    fauxAssistantMessage([fauxText(`echo: ${lastText(context as never).text}`)]);

/** A scripted provider, "faux", that answers every request with `route`. */
export function scriptedModel(route: FauxResponseStep = echo) {
    const faux = fauxProvider({
        tokensPerSecond: 2000,
        models: [
            { id: "faux-1" },
            { id: "faux-2" },
            { id: "faux-vision", input: ["text", "image"] },
            { id: "faux-native" },
        ],
    });

    // A model whose provider takes tool changes in the messages, as Claude 4.8 and 5 and later do.
    Object.assign(faux.getModel("faux-native")!, {
        compat: { supportsMidConvoSystemMessages: true, supportsMidConvoToolChanges: true },
    });

    // Plenty: a test file of many subagents (each of whose turns takes one) used 200 up.
    faux.setResponses(Array.from({ length: 1000 }, () => route));

    return faux;
}

/** Open the app on `dataDir` with the scripted model. Opening the same folder again is a restart; `now` moves its clock. */
export function openApp(
    model: ReturnType<typeof scriptedModel>,
    dataDir = join(root, "data"),
    now?: () => number,
    limits?: Partial<LimitTuning>,
): Promise<App> {
    return PocketApp.open({
        dataDir,
        defaultCwd: work,
        supervised: false,
        log: () => {},
        configureModels: (models) => models.registerNativeProvider(model.provider),
        home,
        ...(now === undefined ? {} : { now }),
        ...(limits === undefined ? {} : { limits }),
    });
}

/** Wait until `check` holds, polling. */
export async function until(
    check: () => Promise<boolean> | boolean,
    what: string,
    timeoutMs = 10_000,
): Promise<void> {
    const started = Date.now();

    while (!(await check())) {
        if (Date.now() - started > timeoutMs) {
            throw new Error(`Timed out waiting for ${what}`);
        }

        await new Promise((resolve) => setTimeout(resolve, 20));
    }
}

/** Record `dollars` more of model usage in a conversation, the way a model response does: the scripted model costs nothing. */
export async function recordCost(app: App, id: ConversationId, dollars: number): Promise<void> {
    await app.harness.commit(async (tx) => {
        const usage = await tx.doc(UsageDoc, id);

        usage.models["faux/faux-1"] ??= {
            input: 0,
            output: 0,
            cacheRead: 0,
            cacheWrite: 0,
            totalTokens: 0,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        };
        usage.models["faux/faux-1"].cost.output += dollars;
        usage.models["faux/faux-1"].cost.total += dollars;
    }, context);
}

export const owner = (app: App) => app.config.users.find((user) => user.role === "owner")!;

/** A session in `cwd` with the scripted model, no thinking. */
export async function newSession(app: App, cwd = work): Promise<ConversationId> {
    // New sessions start with a model someone picked, and none when nobody did: as if the owner picked this one before.
    app.config.lastModel ??= { provider: "faux", modelId: "faux-1", thinkingLevel: "off" };
    const { id } = await app.commands.createSession(owner(app), { cwd });

    await app.commands.configure(id, owner(app), {
        model: { provider: "faux", modelId: "faux-1" },
        thinkingLevel: "off",
    });

    return id;
}

export async function loadTools(app: App, id: ConversationId, ...names: string[]): Promise<void> {
    await (
        await app.conversation(id)
    ).configure(
        { modelTools: { remove: [], add: names.map((name) => ({ name })) } } as never,
        context,
    );
}

/**
 * Offer `subagent` in each session that `app` starts from now on, as if Pi had loaded it: it waits for tool search
 * (`tool-search.ts`), and the scripted Pi of these tests calls it at once.
 */
export function offerSubagents(app: App): void {
    const create = app.commands.createSession.bind(app.commands);

    app.commands.createSession = async (...args: Parameters<typeof create>) => {
        const created = await create(...args);

        await loadTools(app, created.id, "subagent");

        return created;
    };
}

/** Send a message as the owner and wait for Pi's answer. */
export async function say(
    app: App,
    id: ConversationId,
    text: string,
    attachments?: Attachment[],
): Promise<void> {
    const { submissionId } = await app.commands.submit(id, owner(app), {
        text,
        requestId: crypto.randomUUID(),
        ...(attachments === undefined ? {} : { attachments }),
    });

    await (await app.harness.submission(submissionId, context))!.wait(context);
}

/** The texts of a conversation's entries as the model sees them, oldest first. */
export async function modelTexts(app: App, id: ConversationId): Promise<string[]> {
    const view = await (await app.harness.conversation(id, context))!.context(context);

    return view.messages.map((message) => JSON.stringify(message.content));
}

/** A browser tab as the app sees it, recording every event it is sent. Attach it with `app.attach(tab.client)`. */
export function fakeTab(id: ConversationId | undefined, user: User, protocol = 2) {
    const events: { event: string; data: Record<string, unknown> }[] = [];
    const client: Client = {
        id: `tab-${crypto.randomUUID()}`,
        connection: `connection-${crypto.randomUUID()}`,
        user,
        conversationId: id,
        protocol,
        sentEntries: new Set<number>(),
        orderKey: "",
        send: (event: string, data: unknown) =>
            events.push({ event, data: data as Record<string, unknown> }),
    };
    const last = (event: string) => events.findLast((each) => each.event === event)?.data;
    /** A view field as a browser has it: updates leave out the fields that did not change. */
    const field = (name: string) =>
        events.findLast((each) => each.event === "view" && name in each.data)?.data[name];

    return { client, events, last, field };
}

/** Remove the temporary folder: call from `after`, once the app is closed. */
export function cleanUp(): void {
    // A browser's helper processes can still write to its profile here for a moment after it closes: retry, and a
    // folder that stays only warns, so a slow exit does not fail the file.
    try {
        rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch (error) {
        console.warn(`Could not remove ${root}: ${(error as Error).message}`);
    }
}

/**
 * A drop-in that asks a person about a tool call before it runs, as a policy hook would: `asker.ts` in the data folder's
 * extensions. `match` is a regular expression's source, tested on a bash call's command ("" for every bash call); a
 * call it matches waits for Allow or Deny, and the answer is kept in the call's memo, so a restart never asks twice.
 */
export function askerDropIn(match: string): string {
    return `/** Asks before ${match === "" ? "every bash call" : `bash calls matching ${match}`}. */
import { defineExtension, hook, ToolTask } from "@earendil-works/pi-durable";

export default (host) =>
	defineExtension({
		name: "asker",
		hooks: [
			hook(ToolTask, {
				beforeTool: async (call, api, context) => {
					const command = typeof call.arguments?.command === "string" ? call.arguments.command : "";

					if (call.name !== "bash" || !new RegExp(${JSON.stringify(match)}).test(command)) {
						return undefined;
					}

					let answer = await api.memo("pocket.approval", context);

					if (answer === undefined) {
						const createdAt =
							(await api.memo("pocket.approval.created-at", context)) ??
							(await api.memo("pocket.approval.created-at", Date.now(), context));
						const asked = await host.approvals.request(
							{
								id: \`\${api.taskId}:\${call.id}\`,
								conversationId: api.conversationId,
								taskId: api.taskId,
								callId: call.id,
								tool: call.name,
								subject: command,
								reason: "risky",
								createdAt,
							},
							context,
						);

						answer = await api.memo("pocket.approval", asked, context);
					}

					return answer.allow ? undefined : { block: \`\${answer.by} denied this bash call.\` };
				},
			}),
		],
	});
`;
}

/** Put the asker drop-in (`askerDropIn`) in an app's data folder, ready for `setExtensionEnabled(…, "asker.ts", …)`. */
export function writeAsker(dataDir: string, match = ""): void {
    mkdirSync(join(dataDir, "extensions"), { recursive: true });
    writeFileSync(join(dataDir, "extensions", "asker.ts"), askerDropIn(match));
}
