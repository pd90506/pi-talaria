/**
 * Sandbox mode: a dev instance of pi-talaria, run from a thread's worktree on a copy of the real data
 * (`main.ts --sandbox`). It must not act outside itself: whatever the copy holds was the real server's to do.
 *
 * - Schedules, triggers (PR watches, repository watches, webhooks) and Relay are off, whatever the copied settings say:
 *   scheduled messages wait, watches wait, webhooks answer 503, and no chat service is reached.
 * - Push notifications are off: the copied subscriptions are the owner's real phones.
 * - Work the copy caught under way (a run, a compaction, a queued message) is stopped before anything runs, so a turn of
 *   the real server does not go on twice. So is the durable work that would send a session a message by itself: a
 *   subagent's or PiP's report, a linked-session stall watch, a background command's watch, a resend. The runs it stops
 *   are not reported as ended (`run.ended`), so no lead is told that its linked session stopped and sends the work
 *   again: in a sandbox, a session runs only when someone sends it a message.
 * - Background commands it lists belong to the real server's processes: the sandbox only counts a process as a task's
 *   when it carries the sandbox's own marker (`processes.ts`), so it never signals them.
 * - Releases are not managed from it, and the app shows a DEV banner.
 */
import type { Context } from "@earendil-works/chord/context";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";

/** Built-in modules that reach outside the app by themselves: always off in a sandbox. */
export const SANDBOX_OFF: ReadonlySet<string> = new Set([
    "schedules.ts",
    "triggers.ts",
    "pocket-relay.ts",
    // A dev instance starts none of its own.
    "dev-instances.ts",
]);

/**
 * The label of `--sandbox LABEL` or PI_TALARIA_SANDBOX: undefined for no sandbox (unset, empty, `0`, `false`), "" for a
 * sandbox without a label (`1`, `true`).
 */
export function sandboxLabel(value: string | undefined): string | undefined {
    const label = value?.trim() ?? "";
    const lower = label.toLowerCase();

    if (label === "" || lower === "0" || lower === "false") {
        return undefined;
    }

    return lower === "1" || lower === "true" ? "" : label.slice(0, 40);
}

/** A module's choice in a sandbox: the ones that reach outside are off, the rest as the settings say. */
export function sandboxChoice(
    choice: (file: string) => boolean | undefined,
): (file: string) => boolean | undefined {
    return (file) => (SANDBOX_OFF.has(file) ? false : choice(file));
}

/**
 * Background tasks a sandbox keeps: their modules are off above, so they only wait, and stopping them would remove the
 * schedule or watch from the copy, where the owner may want to look at it.
 */
const KEPT: ReadonlySet<string> = new Set([
    "pocket.schedule",
    "pocket.pr-watch",
    "pocket.repo-watch",
]);

/** What `quietCopy` stopped: how many tasks and queued messages, and the conversations whose work it stopped. */
export type Quieted = { stopped: number; conversations: Set<ConversationId> };

/**
 * Stop the work the copied data caught under way, before the harness runs anything: each task a conversation owns (a
 * run, a compaction, and background work such as a report or a watch that would send a message by itself) gets its
 * abort mark, which its abort handler honours once tasks run, and queued messages are withdrawn. Only the schedules and
 * watches in `KEPT` are left, and tasks no definition here can take.
 */
export async function quietCopy(
    harness: Pick<Harness, "inspect" | "abortTask" | "abortSubmission">,
    context: Context,
): Promise<Quieted> {
    const inspection = await harness.inspect(context);
    const conversations = new Set<ConversationId>();
    let stopped = 0;

    for (const submission of inspection.submissions) {
        const result = await harness
            .abortSubmission(submission.id, context)
            .catch(() => "not_found" as const);

        if (result === "aborted") {
            stopped++;
        }
    }

    for (const { record, state } of inspection.tasks) {
        if (
            record.owner !== undefined ||
            record.abortRequested ||
            state.kind === "blocked" ||
            KEPT.has(record.kind)
        ) {
            continue;
        }

        const result = await harness.abortTask(record.id, context).catch(() => "terminal" as const);

        if (result === "marked") {
            stopped++;

            if (!record.background) {
                conversations.add(record.conversationId);
            }
        }
    }

    return { stopped, conversations };
}
