/**
 * Plugins: one page in the sidebar for what extends Pi, as Claude's desktop app has it: MCP connectors (sign in with a
 * click), skills, and extension modules, with a search, filters, and an Add menu.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, sep } from "node:path";
// Types only: at run time this module uses nothing of Pi Pocket's but the host and web.
import type { ExtensionWeb, PocketHost } from "../host.ts";

/** The most of a SKILL.md the page shows. */
const SKILL_BYTES = 64 * 1024;
/** A skill's name, as Pi's skills have them: a folder name. */
const SKILL_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

export default function plugins(host: PocketHost, web: ExtensionWeb) {
    const home = homedir();
    const mine = join(host.agentDir, "skills");

    /** Where a skill comes from, in words. */
    const sourceOf = (path: string) => {
        if (path.startsWith(mine + sep)) {
            return "Pi";
        }

        if (path.startsWith(join(home, ".agents", "skills") + sep)) {
            return "Agents";
        }

        return "Settings";
    };

    const shown = (path: string) =>
        path.startsWith(home + sep) ? `~/${relative(home, path)}` : path;
    const listed = () =>
        host.skills(home).map((skill) => ({
            name: skill.name,
            description: skill.description,
            path: shown(skill.filePath),
            source: sourceOf(skill.filePath),
            modelInvoked: !skill.disableModelInvocation,
        }));

    web.route("GET", "skills", () => ({ skills: listed(), folder: shown(mine) }));

    web.route("GET", "skills/:name", (request) => {
        const skill = host.skills(home).find((each) => each.name === request.params.name);

        if (skill === undefined) {
            throw web.error(404, `There is no skill ${request.params.name}`);
        }

        const size = statSync(skill.filePath).size;
        const text = readFileSync(skill.filePath, "utf8").slice(0, SKILL_BYTES);

        return {
            name: skill.name,
            description: skill.description,
            path: shown(skill.filePath),
            source: sourceOf(skill.filePath),
            text,
            cut: size > SKILL_BYTES,
        };
    });

    // A new skill of the owner's, in Pi's own skills folder, from its SKILL.md.
    web.route("POST", "skills", (request) => {
        const { name, text } = request.body as { name?: unknown; text?: unknown };

        if (typeof name !== "string" || !SKILL_NAME.test(name)) {
            throw web.error(
                400,
                "A skill's name is lowercase letters, digits, and dashes, up to 64 characters.",
            );
        }

        if (typeof text !== "string" || text.trim() === "" || text.length > SKILL_BYTES) {
            throw web.error(400, "Paste the skill's SKILL.md, up to 64 KB.");
        }

        if (!/^---\r?\n[\s\S]*?\bdescription\s*:/m.test(text)) {
            throw web.error(
                400,
                "SKILL.md starts with front matter that has a description: ---, description: …, ---.",
            );
        }

        const folder = join(mine, name);

        if (existsSync(folder)) {
            throw web.error(409, `A skill named ${name} is already there.`);
        }

        mkdirSync(folder, { recursive: true });
        writeFileSync(join(folder, "SKILL.md"), text.endsWith("\n") ? text : `${text}\n`);

        return { skills: listed(), folder: shown(mine) };
    });

    web.client("plugins");
}
