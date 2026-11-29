// The folder tests make their temporary folders in. It imports nothing of the server's, so a test that must not load
// `helpers.ts` (which points Pi's config at a temporary folder) can use it too.
import { lstatSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname } from "node:path";

/**
 * Whether tests can work under `folder`: no folder on the way up is a dot folder, which globs such as `**` pass over
 * (the skills setting), and none can be changed by another user, which the socket checks refuse (`socket-path.ts`).
 */
function plain(folder: string): boolean {
    for (let each = folder; ; each = dirname(each)) {
        const stat = lstatSync(each);
        const sticky = (stat.mode & 0o1000) !== 0;

        if (basename(each).startsWith(".")) {
            return false;
        }

        if (process.platform !== "win32") {
            if (stat.uid !== process.getuid!() && stat.uid !== 0) {
                return false;
            }

            if ((stat.mode & 0o022) !== 0 && !sticky) {
                return false;
            }
        }

        if (each === dirname(each)) {
            return true;
        }
    }
}

/**
 * The system's temporary folder, by its real path (on macOS it is under `/var`, a link to `/private/var`, and the app
 * gives the real path of the folders it works in). Where `TMPDIR` points into a dot folder, or into one another user
 * may change, as some agent sandboxes set it, `/tmp` instead.
 */
export function tempBase(): string {
    const system = realpathSync(tmpdir());

    if (process.platform === "win32" || plain(system)) {
        return system;
    }

    return realpathSync("/tmp");
}
