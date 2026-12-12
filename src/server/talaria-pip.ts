/**
 * Where pip keeps its folders (`~/pip`: the person's memory in `home/`, projects in `projects/`), and, in a dev
 * instance, the copy of them it works on. A dev instance gets the real pip folder copied into its data copy
 * (`dev-instances.ts`): `PI_TALARIA_PIP_DIR` names the copy and `PI_TALARIA_PIP_FROM` the real folder, so the paths
 * the copied data holds (project folders, sessions' working folders) lead to the copy, never to the real files.
 */
import { cpSync, existsSync, mkdirSync } from "node:fs";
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
 * In a sandbox on `data` (`main.ts --sandbox`): make sure its pip folder is its own, `<data>/pip`, even when the server
 * that started it is a release from before dev instances copied it. When `PI_TALARIA_PIP_DIR` is not inside `data`, the
 * pip folder it names is copied there (once: a copy that is there already stays), and the two variables are set to the
 * copy and to the real folder. Returns the pip folder the sandbox uses.
 */
export function ownPipCopy(data: string): string {
    const root = pipRoot();
    const rel = relative(resolve(data), root);

    if (rel !== "" && !rel.startsWith("..") && !isAbsolute(rel)) {
        return root;
    }

    const copy = join(resolve(data), "pip");

    if (!existsSync(copy)) {
        if (existsSync(root)) {
            cpSync(root, copy, { recursive: true, verbatimSymlinks: true });
        } else {
            mkdirSync(copy, { recursive: true, mode: 0o700 });
        }
    }

    process.env.PI_TALARIA_PIP_FROM = root;
    process.env.PI_TALARIA_PIP_DIR = copy;

    return copy;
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

/**
 * Whether `path` is in pip's projects folder (`<pip>/projects`): a project's own folder, where its coordinator works.
 * The folder picker's Recent leaves these out: a project's folder is the project's, not a workspace the person picked.
 */
export function inPipProjects(path: string): boolean {
    const rel = relative(join(pipRoot(), "projects"), inPipCopy(path));

    return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}
