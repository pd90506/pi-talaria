/**
 * Where pip keeps its folders (`~/pip`: the person's memory in `home/`, projects in `projects/`), and, in a dev
 * instance, the copy of them it works on. A dev instance gets the real pip folder copied into its data copy
 * (`dev-instances.ts`): `PI_TALARIA_PIP_DIR` names the copy and `PI_TALARIA_PIP_FROM` the real folder, so the paths
 * the copied data holds (project folders, sessions' working folders) lead to the copy, never to the real files.
 */
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";

/** `~` and `~/…` as the home folder; other paths as they are. */
export function expandHome(path: string): string {
    if (path === "~") {
        return homedir();
    }

    return path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
}

/** Where pip keeps its folders: `PI_TALARIA_PIP_DIR`, or `~/pip`. */
export function pipRoot(): string {
    const given = process.env.PI_TALARIA_PIP_DIR?.trim();

    return given ? resolve(expandHome(given)) : join(homedir(), "pip");
}

/** In a dev instance, the real pip folder its copy was made from (`PI_TALARIA_PIP_FROM`); undefined elsewhere. */
export function pipCopiedFrom(): string | undefined {
    const given = process.env.PI_TALARIA_PIP_FROM?.trim();

    return given ? resolve(expandHome(given)) : undefined;
}

/**
 * A path as this server must use it: in a dev instance, a path in the real pip folder becomes the same path in its
 * copy; any other path stays as it is.
 */
export function inPipCopy(path: string): string {
    const from = pipCopiedFrom();
    const absolute = resolve(path);

    if (from === undefined) {
        return absolute;
    }

    const rel = relative(from, absolute);

    return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel))
        ? join(pipRoot(), rel)
        : absolute;
}
