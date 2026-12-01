/**
 * Tool results too long for the model: the whole text goes to a file in the conversation's folder under
 * `<data>/tool-results/`, and the model gets the start of it with the file's path, as Claude Code does. Pi Durable's
 * harness otherwise keeps the first 50 KB or 2,000 lines of a result and drops the rest with no copy (`boundContent`),
 * so a long page, paper, or thread came back cut off and the agent fetched it again.
 *
 * - `spill`: core's `afterTool` hook calls it after hidden values are taken out (`app.ts`). A result over the harness's
 *   limits becomes a preview and the path. Calls from a codemode script keep their text: the script filters it.
 * - Results that already saved their full text to a temporary file (bash's `full_output` diagnostic) have the file
 *   moved here, with hidden values taken out, so it outlives the temporary folder and every result says the same.
 * - `save`: for tools that cut their own output (codemode's budget, a background task's read).
 * - `prune`: files older than `KEEP_MS` go at start.
 */
import { randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, readFile, rm, rmdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import type { ConversationId, ToolExecutionResult, ToolHookCall } from "@earendil-works/pi-durable";

/** Pi Durable's default output limits (`DEFAULT_MAX_BYTES`, `DEFAULT_MAX_LINES`): past either, a result is cut. */
export const SPILL_BYTES = 50 * 1024;
export const SPILL_LINES = 2000;
/** What the model sees of a spilled result: the start, within both. */
export const PREVIEW_BYTES = 10 * 1024;
export const PREVIEW_LINES = 200;
/** How long saved results are kept. */
export const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
/** A moved file larger than this is copied as it is, not read into memory to hide values. */
const MAX_CLEAN_BYTES = 32 * 1024 * 1024;
/** Tools that budget their own output and save its whole text themselves. */
const OWN_BUDGET = new Set(["codemode"]);

type Content = NonNullable<ToolExecutionResult["output"]>;

/** How to read a saved file, for the end of a note. */
export const READ_HINT =
    "Read it with read (offset and limit) or search it with grep; do not run the command or fetch the source again to see the rest.";

function lineCount(text: string): number {
    let lines = 1;

    for (let at = text.indexOf("\n"); at !== -1; at = text.indexOf("\n", at + 1)) {
        lines++;
    }

    return lines;
}

function size(bytes: number): string {
    return bytes < 1024 * 1024
        ? `${(bytes / 1024).toFixed(1)} KB`
        : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** The start of `text` within `PREVIEW_BYTES` and `PREVIEW_LINES`, cut at a line end where one is near. */
export function preview(text: string): string {
    let end = 0;
    let lines = 0;
    let bytes = 0;

    while (end < text.length && lines < PREVIEW_LINES) {
        const next = text.indexOf("\n", end);
        const stop = next === -1 ? text.length : next + 1;
        const add = Buffer.byteLength(text.slice(end, stop));

        if (bytes + add > PREVIEW_BYTES) {
            if (lines === 0) {
                // One long line: cut inside it, on a character boundary.
                const cut = Buffer.from(text.slice(end, stop)).subarray(0, PREVIEW_BYTES);

                return cut.toString().replace(/�$/, "");
            }

            break;
        }

        bytes += add;
        lines++;
        end = stop;
    }

    return text.slice(0, end).replace(/\n$/, "");
}

/** A file name part from a tool name: letters, digits, `-` and `_`. */
function safeName(name: string): string {
    return name.replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 40) || "tool";
}

export class ToolOutputs {
    readonly root: string;
    readonly #hide: (text: string, conversationId: ConversationId) => string;

    constructor(
        dataDir: string,
        hide: (text: string, conversationId: ConversationId) => string = (text) => text,
    ) {
        this.root = join(dataDir, "tool-results");
        this.#hide = hide;
    }

    /** The folder of one conversation's saved results. */
    folder(conversationId: ConversationId | number): string {
        return join(this.root, String(conversationId));
    }

    /** Save `text` for the conversation; the file's path. Hidden values are taken out first. */
    async save(
        conversationId: ConversationId,
        tool: string,
        text: string,
        extension = ".md",
    ): Promise<string> {
        const folder = this.folder(conversationId);

        await mkdir(folder, { recursive: true, mode: 0o700 });
        const path = join(
            folder,
            `${safeName(tool)}-${Date.now()}-${randomBytes(4).toString("hex")}${extension}`,
        );

        await writeFile(path, this.#hide(text, conversationId), { mode: 0o600 });

        return path;
    }

    /**
     * The result as the model should get it: unchanged when it fits; otherwise its text saved and replaced with a
     * preview and the path. `undefined` when nothing changed.
     */
    async spill(
        call: ToolHookCall,
        result: ToolExecutionResult,
        conversationId: ConversationId,
    ): Promise<ToolExecutionResult | undefined> {
        // A codemode script reads a nested call's text itself, and keeps what it needs.
        if (call.parent !== undefined) {
            return undefined;
        }

        const moved = await this.#move(result, conversationId);
        const current = moved ?? result;
        const output = current.output;

        if (OWN_BUDGET.has(call.name) || output === undefined) {
            return moved;
        }

        const text = output.flatMap((item) => (item.type === "text" ? [item.text] : [])).join("");
        const bytes = Buffer.byteLength(text);
        const lines = lineCount(text);

        if (bytes <= SPILL_BYTES && lines <= SPILL_LINES) {
            return moved;
        }

        let note: string;

        try {
            const path = await this.save(conversationId, call.name, text);

            note = `Output too large (${size(bytes)}, ${lines} lines). Full output saved to: ${path}\n${READ_HINT}\n\nPreview (first ${size(PREVIEW_BYTES)} or ${PREVIEW_LINES} lines):\n`;
        } catch (error) {
            // Without a file, the harness keeps what it can, as before.
            note = `Output too large (${size(bytes)}, ${lines} lines), and it could not be saved (${error instanceof Error ? error.message : String(error)}). Preview:\n`;
        }

        const content: Content = [
            { type: "text", text: `${note}${preview(text)}` },
            ...output.filter((item) => item.type !== "text"),
        ];

        return { ...current, output: content };
    }

    /**
     * A result whose tool saved its full output to a temporary file (bash's `full_output` diagnostic), with that file
     * moved into the conversation's folder; `undefined` when there is none.
     */
    async #move(
        result: ToolExecutionResult,
        conversationId: ConversationId,
    ): Promise<ToolExecutionResult | undefined> {
        const diagnostics = result.diagnostics ?? [];
        const index = diagnostics.findIndex((each) => each.code === "full_output");

        if (index === -1) {
            return undefined;
        }

        const from = /^Full output: (.+)$/.exec(diagnostics[index]!.message)?.[1];
        const temp = tmpdir();

        if (from === undefined || relative(temp, from).startsWith("..") || from === temp) {
            return undefined;
        }

        let to: string;

        try {
            const folder = this.folder(conversationId);

            await mkdir(folder, { recursive: true, mode: 0o700 });
            to = join(
                folder,
                `${basename(from).replace(/\.[^.]*$/, "")}-${randomBytes(4).toString("hex")}.log`,
            );

            if ((await stat(from)).size <= MAX_CLEAN_BYTES) {
                const text = await readFile(from, "utf8");

                await writeFile(to, this.#hide(text, conversationId), { mode: 0o600 });
            } else {
                await pipeline(createReadStream(from), createWriteStream(to, { mode: 0o600 }));
            }

            await rm(from, { force: true });
            // The folder Pi Durable made for it (`createTempFile`), when nothing else is in it.
            await rmdir(dirname(from)).catch(() => undefined);
        } catch {
            return undefined;
        }

        const swap = (value: unknown): unknown =>
            typeof value === "string"
                ? value.split(from).join(to)
                : Array.isArray(value)
                  ? value.map(swap)
                  : value !== null && typeof value === "object"
                    ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swap(v)]))
                    : value;
        const next = [...diagnostics];

        next[index] = {
            ...diagnostics[index]!,
            message: `Full output saved to: ${to}\n${READ_HINT}`,
        };

        // The output itself is kept as it is: the harness reports its own cut only while `afterTool` keeps the output.
        return {
            ...result,
            ...(result.details === undefined ? {} : { details: swap(result.details) as never }),
            ...(result.structuredOutput === undefined
                ? {}
                : { structuredOutput: swap(result.structuredOutput) as never }),
            diagnostics: next,
        };
    }

    /** Remove saved results older than `KEEP_MS`, and folders left empty. */
    async prune(now = Date.now()): Promise<void> {
        let folders: string[];

        try {
            folders = await readdir(this.root);
        } catch {
            return;
        }

        for (const name of folders) {
            const folder = join(this.root, name);

            try {
                const files = await readdir(folder);
                let left = files.length;

                for (const file of files) {
                    const path = folder + sep + file;

                    if (now - (await stat(path)).mtimeMs > KEEP_MS) {
                        await rm(path, { force: true });
                        left--;
                    }
                }

                if (left === 0) {
                    await rmdir(folder).catch(() => undefined);
                }
            } catch {
                // Another prune, or a file in use: the next start tries again.
            }
        }
    }
}
