// Projects' browser module. At the top of the session list: PiP and the projects, newest activity first, each with
// where it stands and what waits on the person; the sessions of projects leave the list below (a filter turns that
// off). Beside a project's coordinator or thread: the project, its threads by state, and its memory. A page lists every
// project as Claude's Projects page does (pinned ones first, as cards), and makes new ones. After a handoff from PiP,
// the tab that showed PiP opens the project. It uses `pocket`, and the app's own `/api/subagents` for a thread's ⋯
// menu.
import { createProjectSettings } from "./settings.js";

export const pocketApi = 2;

/** Lucide's folder-kanban icon. */
const GEAR_PATH =
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z";

const PROJECTS_PATH =
    "M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z M8 10v4 M12 10v2 M16 10v6";

/** Where the app docks panels beside the conversation, as `web/store.js` says; narrower, a panel covers the screen. */
const BESIDE = "(min-width: 1100px)";

/**
 * The Threads panel's groups, as Claude's Threads panel has them: what waits on the person (a question, a failure, a
 * review, an open or closed PR), then what runs, then the quiet ones, then the resolved ones, faded.
 */
const PANEL_GROUPS = [
    ["attention", "Waiting on you", ["waiting", "failed", "pr-closed", "review", "pr-open"]],
    ["working", "Working", ["working"]],
    ["idle", "Idle", ["idle"]],
    ["resolved", "Resolved", ["resolved"]],
];

/** The panel's filters: which threads the list shows. */
const FILTERS = [
    ["all", "All threads"],
    ["open", "Open threads"],
    ["attention", "Waiting on you"],
];

/** Lucide's list-filter icon, its book-open for the project's memory, and its git-pull-request for a thread's PR. */
const PR_PATH =
    "M18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M13 6h3a2 2 0 0 1 2 2v7 M6 9v12";
const FILTER_PATH = "M3 6h18 M7 12h10 M10 18h4";
/** Lucide's layout-template, for the Artifacts tab. */
const ARTIFACTS_PATH = "M3 3h18v7H3z M3 14h9v7H3z M16 14h5v7h-5z";
const MEMORY_PATH =
    "M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z";

/** Lucide's arrow-up-down, for the Projects page's sort. */
const SORT_PATH = "m21 16-4 4-4-4 M17 20V4 M3 8l4-4 4 4 M7 4v16";

/** A project's tile color on the Projects page, the same each time for its id: one of six hues (`style.css`). */
function hueOf(id) {
    let hash = 0;

    for (const char of String(id)) {
        hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    }

    return hash % 6;
}

/** When a project was last active, as Claude's project cards say it: "just now", "12 hours ago", "2 days ago", "Nov 23". */
function cardWhen(at, now = Date.now()) {
    const minutes = Math.floor((now - at) / 60_000);
    const plural = (count, unit) => `${count} ${unit}${count === 1 ? "" : "s"} ago`;

    if (minutes < 1) {
        return "just now";
    }

    if (minutes < 60) {
        return plural(minutes, "minute");
    }

    if (minutes < 24 * 60) {
        return plural(Math.floor(minutes / 60), "hour");
    }

    if (minutes < 7 * 24 * 60) {
        return plural(Math.floor(minutes / (24 * 60)), "day");
    }

    const date = new Date(at);

    return date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        ...(date.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }),
    });
}

/** When `at` was, as short as Claude's lists say it: "now", "5m", "3h", "4d", then "Nov 16". */
function shortWhen(at, now = Date.now()) {
    const minutes = Math.floor((now - at) / 60_000);

    if (minutes < 1) {
        return "now";
    }

    if (minutes < 60) {
        return `${minutes}m`;
    }

    if (minutes < 24 * 60) {
        return `${Math.floor(minutes / 60)}h`;
    }

    if (minutes < 7 * 24 * 60) {
        return `${Math.floor(minutes / (24 * 60))}d`;
    }

    const date = new Date(at);

    return date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        ...(date.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }),
    });
}

/** How long ago `at` was, in a few words. */
function ago(at) {
    const minutes = Math.round((Date.now() - at) / 60_000);

    if (minutes < 1) {
        return "just now";
    }

    if (minutes < 60) {
        return `${minutes} min ago`;
    }

    const hours = Math.round(minutes / 60);

    return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}

/** The message box's commands a coordinator goes without (`pocket.hideCommands`); `skill:*` is every skill. */
const COORDINATOR_HIDDEN = [
    "new",
    "cwd",
    "plan",
    "until",
    "watch",
    "branch",
    "changes",
    "browser",
    "trust",
    "skill:*",
];

export default function setup(pocket) {
    const { html, useEffect, useState, Loader, Icon } = pocket;

    // ─── What the server says of the projects, shared by every view of this tab ───

    let latest = null;
    let failure = null;
    let asking = null;
    const hearers = new Set();
    /** The sessions of projects (coordinators and threads), which the session list leaves out. */
    let projectSessions = new Set();
    /** The session list's filter, and whether it hides the projects' sessions now (on until turned off). */
    let filter = null;
    let hiding = true;
    const keeps = (session) => !projectSessions.has(session.id);

    /** Whether the server said the projects changed while a read was on its way: then read once more after it. */
    let again = false;
    /** The projects the sidebar lists: not archived, and with their folder there. */
    const active = (data) =>
        (data?.projects ?? []).filter(
            (project) => project.status !== "archived" && !project.missing,
        );

    /** Read the projects once, and tell every view. */
    const read = async () => {
        try {
            const data = await pocket.api("projects");

            latest = data;
            failure = null;
            // Only the sidebar's projects: the sessions of an archived project stay in the list.
            projectSessions = new Set(
                active(data).flatMap((project) => [
                    project.coordinator,
                    ...project.threads.map((each) => each.id),
                ]),
            );
            // New functions: the list asks again which sessions it keeps, and their chips.
            filter?.update({ match: hiding ? (session) => keeps(session) : null });
            chips?.update({ chips: (session) => chipsOf(session) });
            status?.update({ status: (session) => statusOf(session) });
        } catch (error) {
            failure = error.message;
        }

        for (const hear of hearers) {
            hear({ data: latest, failure });
        }
    };

    /** Read the projects; a change said during a read reads again after it, and the promise waits for that too. */
    const refresh = () => {
        if (asking !== null) {
            again = true;

            return asking;
        }

        asking = (async () => {
            do {
                again = false;
                await read();
            } while (again);

            asking = null;
        })();

        return asking;
    };

    /** The projects as the server last said, and whether it failed; asks again when the server says they changed. */
    function useProjects() {
        const [now, setNow] = useState({ data: latest, failure });

        useEffect(() => {
            hearers.add(setNow);

            // A read that ended between the render and now was not heard: take what it said.
            if (latest === null) {
                void refresh();
            } else {
                setNow({ data: latest, failure });
            }

            return () => hearers.delete(setNow);
        }, []);

        return now;
    }

    pocket.on("changed", () => void refresh());

    // A coordinator organizes and threads do the work: the message box leaves out the commands for working in a folder
    // (a new session there, another folder or branch, plan mode, /until, /watch, the browser) and Pi's skills, which a
    // coordinator does not load.
    pocket.hideCommands((id) =>
        (latest?.projects ?? []).some((project) => project.coordinator === id)
            ? COORDINATOR_HIDDEN
            : [],
    );

    /** The session this tab shows, kept current. */
    function useShown() {
        const [shown, setShown] = useState(pocket.conversationId());

        useEffect(() => pocket.onConversation(setShown), []);

        return shown;
    }

    /** The project a session belongs to: as its coordinator, or as one of its threads. */
    const projectOf = (data, id) =>
        data?.projects.find(
            (project) =>
                project.coordinator === id || project.threads.some((each) => each.id === id),
        );

    /** How many of a project's threads are in each state. */
    const countsOf = (project) => {
        const counts = {};

        for (const each of project.threads) {
            counts[each.state] = (counts[each.state] ?? 0) + 1;
        }

        return counts;
    };

    // PiP handed a topic over to a project: the tab that shows that PiP opens the project's coordinator.
    pocket.on("open", (data) => {
        if (
            Number.isSafeInteger(data?.id) &&
            data.id > 0 &&
            data.from !== undefined &&
            Number(pocket.conversationId()) === data.from
        ) {
            pocket.openConversation(data.id);
        }
    });

    /** Lucide's folder icon, for the folders a new project's threads work in. */
    const FOLDER_PATH =
        "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z";

    /**
     * The folders a project's threads work in, picked with the app's folder picker, never typed: each a row that can go,
     * and Add folder. `folders`, absolute paths; `onChange` gets the new list.
     */
    function FolderList({ folders, onChange, disabled = false }) {
        const add = async () => {
            const path = await pocket.pickFolder?.({
                title: "Add a folder",
                start: folders.at(-1),
                action: "Add folder",
            });

            if (path && !folders.includes(path)) {
                onChange([...folders, path]);
            }
        };

        return html`<div class="talaria-folders">
            ${folders.map(
                (each) =>
                    html`<div class="talaria-folder" key=${each}>
                        <${Icon} path=${FOLDER_PATH} size=${16} />
                        <span class="mono grow" title=${each}>${each}</span>
                        <button
                            type="button"
                            class="icon-button"
                            aria-label=${`Remove ${each}`}
                            title="Remove"
                            disabled=${disabled}
                            onClick=${() => onChange(folders.filter((folder) => folder !== each))}
                        >
                            <${Icon} name="close" size=${15} />
                        </button>
                    </div>`,
            )}
            <button type="button" class="talaria-folder-add" disabled=${disabled} onClick=${add}>
                <${Icon} name="plus" size=${15} />
                <span>Add folder</span>
            </button>
        </div>`;
    }

    /**
     * The form for a new project, as Claude's: its name, its goal (optional), and the folders its threads may work in
     * (optional), each picked with the folder picker.
     */
    function NewProject({ onMade, onCancel }) {
        const [name, setName] = useState("");
        const [goal, setGoal] = useState("");
        const [folders, setFolders] = useState([]);
        const [busy, setBusy] = useState(false);
        const [error, setError] = useState(null);

        const make = async (event) => {
            event.preventDefault();

            if (name.trim() === "" || busy) {
                return;
            }

            setBusy(true);
            setError(null);

            try {
                const made = await pocket.api("projects", {
                    name,
                    folders,
                    ...(goal.trim() === "" ? {} : { goal }),
                });

                setName("");
                setGoal("");
                setFolders([]);
                onMade(made);
            } catch (failure) {
                setError(failure.message);
            } finally {
                setBusy(false);
            }
        };

        const field = {
            autocomplete: "off",
            "data-1p-ignore": true,
            "data-lpignore": "true",
            "data-bwignore": true,
            "data-form-type": "other",
        };

        return html`<form
            class="talaria-new"
            autocomplete="off"
            data-1p-ignore
            data-lpignore="true"
            data-form-type="other"
            onSubmit=${make}
        >
            <label class="talaria-field">
                <span class="talaria-label">Project name</span>
                <input
                    ...${field}
                    value=${name}
                    name="talaria-project"
                    placeholder="Name your project"
                    maxlength="80"
                    autofocus
                    onInput=${(event) => setName(event.currentTarget.value)}
                />
            </label>
            <label class="talaria-field">
                <span class="talaria-label">
                    Project goal <span class="talaria-optional">(optional)</span>
                </span>
                <textarea
                    ...${field}
                    rows="3"
                    value=${goal}
                    maxlength="8000"
                    placeholder="What are you trying to achieve?"
                    onInput=${(event) => setGoal(event.currentTarget.value)}
                ></textarea>
            </label>
            <div class="talaria-field">
                <span class="talaria-label">
                    Folders <span class="talaria-optional">(optional)</span>
                </span>
                <span class="talaria-hint"
                    >Folders on this machine that the project's threads may work in.</span
                >
                <${FolderList} folders=${folders} onChange=${setFolders} disabled=${busy} />
            </div>
            ${error && html`<div class="error-box">${error}</div>`}
            <div class="sheet-actions">
                ${
                    onCancel &&
                    html`<button type="button" class="button" onClick=${onCancel}>Cancel</button>`
                }
                <button type="submit" class="button primary" disabled=${busy || name.trim() === ""}>
                    ${busy ? "Creating…" : "Create project"}
                </button>
            </div>
        </form>`;
    }

    /**
     * A level's memory files (`home`: the person's; else a project's id), folded until opened: tap one to read and change
     * it. A save replaces the version shown, so an agent's newer write is never lost unseen.
     */
    function Memory({ level, title, alwaysOpen = false }) {
        const [folded, setOpen] = useState(false);
        const open = alwaysOpen || folded;
        const [files, setFiles] = useState(null);
        const [file, setFile] = useState(null);
        const [draft, setDraft] = useState("");
        const [newName, setNewName] = useState("");
        const [error, setError] = useState(null);
        const [busy, setBusy] = useState(false);
        const base = `memory/${encodeURIComponent(level)}`;

        const load = async () => {
            try {
                setFiles((await pocket.api(base)).files);
                setError(null);
            } catch (failure) {
                setError(failure.message);
            }
        };

        useEffect(() => {
            if (!open) {
                return undefined;
            }

            void load();

            return pocket.on("changed", () => void load());
        }, [open]);

        const pick = async (name) => {
            setError(null);

            try {
                const found = await pocket.api(`${base}/${encodeURIComponent(name)}`);

                setFile({ name, version: found.version });
                setDraft(found.text);
            } catch (failure) {
                setError(failure.message);
            }
        };

        const save = async (remove = false) => {
            setBusy(true);
            setError(null);

            try {
                const done = await pocket.api(
                    `${base}/${encodeURIComponent(file.name)}`,
                    remove
                        ? { delete: true, version: file.version }
                        : { text: draft, version: file.version },
                );

                setFile(remove ? null : { name: file.name, version: done.version });
                await load();
            } catch (failure) {
                setError(failure.message);
            } finally {
                setBusy(false);
            }
        };

        const make = (event) => {
            event.preventDefault();

            const name = newName.trim().replace(/(\.md)?$/i, ".md");

            if (name !== ".md") {
                setFile({ name, version: "new" });
                setDraft("");
                setNewName("");
            }
        };

        return html`<div class=${`talaria-memory ${alwaysOpen ? "talaria-memory-sheet" : ""}`}>
            ${
                !alwaysOpen &&
                html`<button
                    type="button"
                    class="talaria-group talaria-toggle"
                    aria-expanded=${open}
                    onClick=${() => setOpen(!open)}
                >
                    ${open ? "Hide" : "Show"} ${title}
                </button>`
            }
            ${
                open &&
                html`<div class="talaria-memory-body">
                    ${error && html`<div class="error-box">${error}</div>`}
                    ${
                        files === null
                            ? html`<${Loader} label="Reading the memory" />`
                            : files.length === 0
                              ? html`<p class="muted small">No memory files yet.</p>`
                              : files.map(
                                    (each) =>
                                        html`<button
                                            type="button"
                                            class=${`list-item talaria-thread${file?.name === each.name ? " selected" : ""}`}
                                            onClick=${() => pick(each.name)}
                                        >
                                            <span class="grow">
                                                <span class="mono">${each.name}</span>
                                                <span class="muted small"
                                                    >${each.bytes} bytes · ${ago(each.at)}</span
                                                >
                                            </span>
                                        </button>`,
                                )
                    }
                    ${
                        file &&
                        html`<div class="talaria-memory-file">
                            <div class="mono small">${file.name}</div>
                            <textarea
                                rows="10"
                                value=${draft}
                                spellcheck=${false}
                                autocomplete="off"
                                data-1p-ignore
                                data-lpignore="true"
                                data-form-type="other"
                                onInput=${(event) => setDraft(event.currentTarget.value)}
                            ></textarea>
                            <div class="sheet-actions">
                                ${
                                    file.version !== "new" &&
                                    html`<button
                                        type="button"
                                        class="button"
                                        disabled=${busy}
                                        onClick=${() => save(true)}
                                    >
                                        Delete
                                    </button>`
                                }
                                <button
                                    type="button"
                                    class="button primary"
                                    disabled=${busy || draft.trim() === ""}
                                    onClick=${() => save()}
                                >
                                    ${busy ? "Saving…" : "Save"}
                                </button>
                            </div>
                        </div>`
                    }
                    <form
                        class="talaria-memory-new"
                        autocomplete="off"
                        data-1p-ignore
                        data-lpignore="true"
                        data-form-type="other"
                        onSubmit=${make}
                    >
                        <input
                            value=${newName}
                            placeholder="New file, e.g. decisions.md"
                            autocomplete="off"
                            data-1p-ignore
                            data-lpignore="true"
                            data-form-type="other"
                            onInput=${(event) => setNewName(event.currentTarget.value)}
                        />
                        <button type="submit" class="button" disabled=${newName.trim() === ""}>
                            New
                        </button>
                    </form>
                </div>`
            }
        </div>`;
    }

    /** How the page orders projects, as Claude's sort menu offers it. */
    const SORTS = [
        ["activity", "Recent activity"],
        ["name", "Name"],
        ["created", "Date created"],
    ];

    /**
     * The page, as Claude's Projects page: a big title, search, sort, and New project; then the pinned projects and the
     * others, two cards a row. A card opens the project's coordinator; its ⋯ pins or unpins it (the owner's).
     */
    function Projects({ close }) {
        const [data, setData] = useState(null);
        const [error, setError] = useState(null);
        const [query, setQuery] = useState("");
        const [searching, setSearching] = useState(false);
        const [sort, setSortNow] = useState(
            SORTS.some(([id]) => id === kept.sort) ? kept.sort : "activity",
        );
        const [sortMenu, setSortMenu] = useState(false);
        const [menu, setMenu] = useState(null);
        const owner = pocket.me()?.role === "owner";

        const load = async () => {
            try {
                setData(await pocket.api("projects"));
                setError(null);
            } catch (failure) {
                setError(failure.message);
            }
        };

        useEffect(() => {
            void load();

            return pocket.on("changed", () => void load());
        }, []);

        // A tap anywhere else closes an open menu.
        useEffect(() => {
            if (!sortMenu && menu === null) {
                return undefined;
            }

            const away = (event) => {
                if (!event.target.closest?.(".talaria-pmenu-host")) {
                    setSortMenu(false);
                    setMenu(null);
                }
            };

            addEventListener("pointerdown", away, true);

            return () => removeEventListener("pointerdown", away, true);
        }, [sortMenu, menu]);

        const open = (project) => {
            close?.();
            pocket.openConversation(project.coordinator);
        };

        const setSort = (next) => {
            setSortNow(next);
            keep({ sort: next });
            setSortMenu(false);
        };

        const pin = async (project) => {
            setMenu(null);

            try {
                await pocket.api(`projects/${encodeURIComponent(project.id)}/pin`, {
                    pinned: !project.pinned,
                });
                await load();
            } catch (failure) {
                pocket.notify("error", failure.message);
            }
        };

        const head = html`<header class="talaria-phead">
            <button
                type="button"
                class="icon-button talaria-pback"
                aria-label="Back"
                title="Back to the conversation"
                onClick=${() => close?.()}
            >
                <${Icon} name="back" size=${18} />
            </button>
            <h1>Projects</h1>
            <div class="talaria-pactions">
                ${
                    searching &&
                    html`<input
                        class="talaria-psearch"
                        type="search"
                        placeholder="Search projects"
                        aria-label="Search projects"
                        value=${query}
                        autofocus
                        ref=${(element) => element && !element.dataset.focused && ((element.dataset.focused = "1"), element.focus())}
                        onInput=${(event) => setQuery(event.currentTarget.value)}
                        onKeyDown=${(event) => {
                            if (event.key === "Escape") {
                                event.preventDefault();
                                event.stopPropagation();
                                setQuery("");
                                setSearching(false);
                            }
                        }}
                    />`
                }
                <button
                    type="button"
                    class=${`icon-button ${searching ? "on" : ""}`}
                    aria-label="Search"
                    title="Search"
                    aria-pressed=${searching}
                    onClick=${() => {
                        setSearching(!searching);
                        setQuery("");
                    }}
                >
                    <${Icon} name="search" size=${18} />
                </button>
                <span class="talaria-pmenu-host">
                    <button
                        type="button"
                        class=${`icon-button ${sortMenu ? "on" : ""}`}
                        aria-label="Sort"
                        title="Sort"
                        aria-haspopup="menu"
                        aria-expanded=${sortMenu}
                        onClick=${() => setSortMenu(!sortMenu)}
                    >
                        <${Icon} path=${SORT_PATH} size=${18} />
                    </button>
                    ${
                        sortMenu &&
                        html`<div class="talaria-menu talaria-pmenu" role="menu">
                            <div class="talaria-menu-head">Sort by</div>
                            ${SORTS.map(
                                ([id, label]) =>
                                    html`<button
                                        key=${id}
                                        type="button"
                                        role="menuitemradio"
                                        aria-checked=${sort === id}
                                        onClick=${() => setSort(id)}
                                    >
                                        ${label}
                                        ${sort === id && html`<${Icon} name="check" size=${15} />`}
                                    </button>`,
                            )}
                        </div>`
                    }
                </span>
                <button
                    type="button"
                    class="button primary talaria-pnew"
                    onClick=${() => pocket.openSheet("new-project")}
                >
                    New project
                </button>
            </div>
        </header>`;

        if (error && !data) {
            return html`<div class="talaria-projects">
                ${head}
                <div class="error-box">${error}</div>
                <button class="button" onClick=${load}>Try again</button>
            </div>`;
        }

        if (!data) {
            return html`<div class="talaria-projects">
                ${head}
                <${Loader} label="Reading the projects" />
            </div>`;
        }

        const words = query.trim().toLowerCase();
        const order = {
            activity: (a, b) => b.lastActive - a.lastActive,
            name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
            created: (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0),
        }[sort];
        const shown = data.projects
            .filter((project) => words === "" || project.name.toLowerCase().includes(words))
            .sort(order);
        const live = shown.filter((project) => project.status !== "archived");
        const sections = [
            ["pinned", "Pinned", live.filter((project) => project.pinned)],
            ["other", "Other projects", live.filter((project) => !project.pinned)],
            ["archived", "Archived", shown.filter((project) => project.status === "archived")],
        ];
        const anyPinned = sections[0][2].length > 0;

        const card = (project) =>
            html`<div key=${project.id} class="talaria-pcard-host talaria-pmenu-host">
                <button
                    type="button"
                    class="talaria-pcard"
                    disabled=${project.missing}
                    onClick=${() => open(project)}
                >
                    <span class="talaria-picon" data-hue=${hueOf(project.id)} aria-hidden="true">
                        ${
                            project.icon
                                ? html`<span class="talaria-picon-emoji">${project.icon}</span>`
                                : html`<${Icon} path=${PROJECTS_PATH} size=${18} />`
                        }
                    </span>
                    <span class="talaria-ptext">
                        <span class="talaria-name">${project.name}</span>
                        <span class="talaria-pwhen">
                            ${
                                project.missing
                                    ? "Its coordinator session is gone"
                                    : cardWhen(project.lastActive)
                            }
                        </span>
                    </span>
                </button>
                ${
                    owner &&
                    html`<button
                        type="button"
                        class=${`icon-button talaria-pmore ${menu === project.id ? "on" : ""}`}
                        aria-label=${`More for ${project.name}`}
                        title="More"
                        aria-haspopup="menu"
                        aria-expanded=${menu === project.id}
                        onClick=${() => setMenu(menu === project.id ? null : project.id)}
                    >
                        <${Icon} name="more" size=${16} />
                    </button>`
                }
                ${
                    menu === project.id &&
                    html`<div class="talaria-menu talaria-pmenu" role="menu">
                        <button type="button" role="menuitem" onClick=${() => void pin(project)}>
                            ${project.pinned ? "Unpin" : "Pin"}
                            <${Icon} name="pin" size=${15} />
                        </button>
                    </div>`
                }
            </div>`;

        return html`<div class="talaria-projects">
            ${head}
            ${
                data.projects.length === 0
                    ? html`<div class="talaria-pempty">
                          <p>No projects yet.</p>
                          <p class="muted small">
                              A project keeps a coordinator and its threads together, in
                              <span class="mono">${data.root}/projects/</span>.
                          </p>
                      </div>`
                    : shown.length === 0
                      ? html`<p class="muted talaria-pempty">
                            No projects match “${query.trim()}”.
                        </p>`
                      : sections.map(([id, label, list]) =>
                            list.length === 0
                                ? null
                                : html`<section
                                      key=${id}
                                      class=${`talaria-psection talaria-psection-${id}`}
                                  >
                                      ${(anyPinned || id !== "other") && html`<h2>${label}</h2>`}
                                      <div class="talaria-pgrid">${list.map(card)}</div>
                                  </section>`,
                        )
            }
        </div>`;
    }

    /** The New project sheet: the form; a project made opens its coordinator. */
    function NewProjectSheet({ close }) {
        return html`<${NewProject}
            onCancel=${close}
            onMade=${(made) => {
                close?.();
                pocket.closePage?.();
                pocket.openConversation(made.coordinator ?? made.id);
            }}
        />`;
    }

    /** The person's own memory (kept by PiP): from the menu, the launcher. */
    function YourMemory() {
        return html`<${Memory}
            level="home"
            title="your memory (kept by PiP)"
            alwaysOpen=${true}
        />`;
    }

    /** The panel's choices of this tab, kept across reloads: its filter, and the groups folded away. */
    const kept = (() => {
        try {
            return JSON.parse(localStorage.getItem("talaria-threads-panel") ?? "{}") ?? {};
        } catch {
            return {};
        }
    })();

    const keep = (patch) => {
        Object.assign(kept, patch);

        try {
            localStorage.setItem("talaria-threads-panel", JSON.stringify(kept));
        } catch {
            // Private mode: the choice lasts this page only.
        }
    };

    /**
     * A thread's state as a small mark, in the tone of its status pill (`STATUS`): half a circle for what waits on the
     * person, a turning arc for one at work, a dashed circle for an idle one, a check for a resolved one.
     */
    function StateMark({ state }) {
        const [label, tone] = STATUS[state] ?? STATUS.idle;
        const shape =
            state === "resolved"
                ? html`<circle cx="8" cy="8" r="7" class="fill" />
                      <path d="M5 8.2 7.1 10.2 11 6.2" class="tick" />`
                : state === "idle"
                  ? html`<circle cx="8" cy="8" r="6.25" class="dash" />`
                  : state === "working"
                    ? html`<circle cx="8" cy="8" r="6.25" class="ring" />
                          <path d="M8 1.75a6.25 6.25 0 0 1 6.25 6.25" class="arc" />`
                    : state === "failed" || state === "pr-closed"
                      ? html`<circle cx="8" cy="8" r="6.25" class="ring" />
                            <path d="M8 4.6v4.2 M8 11.3v.1" class="bang" />`
                      : html`<circle cx="8" cy="8" r="6.25" class="ring" />
                            <path d="M8 3.5a4.5 4.5 0 0 1 0 9z" class="half" />`;

        return html`<svg
            class="talaria-mark"
            data-tone=${tone}
            data-state=${state}
            width="16"
            height="16"
            viewBox="0 0 16 16"
            role="img"
            aria-label=${label}
        >
            <title>${label}</title>
            ${shape}
        </svg>`;
    }

    /** A checklist in a line: how many steps are done, and the one in progress (or the next). */
    function checklistLine(list) {
        const done = list.steps.filter((each) => each.state === "done").length;
        const now =
            list.steps.find((each) => each.state === "doing") ??
            list.steps.find((each) => each.state === "todo");

        return `${done}/${list.steps.length}${now ? ` · ${now.text}` : ""}`;
    }

    /**
     * A checklist from the text a thread posted (`project_thread checklist`), as the server reads it: a header, then
     * one step per line marked ✓, ✱, or ○. Lines without a mark after the header are left out, as a call still being
     * written can end mid-line.
     */
    function parseChecklist(text) {
        const MARKS = {
            "✓": "done",
            "✔": "done",
            "✱": "doing",
            "*": "doing",
            "○": "todo",
            "◯": "todo",
        };
        const steps = [];
        let header = "";

        for (const raw of String(text ?? "").split("\n")) {
            const line = raw.replace(/\s+/g, " ").trim();
            const mark = [...line][0];

            if (line === "") {
                continue;
            }

            if (MARKS[mark] === undefined) {
                if (steps.length === 0 && header === "") {
                    header = line;
                }

                continue;
            }

            const words = line.slice(mark.length).trim();

            if (words !== "") {
                steps.push({ state: MARKS[mark], text: words });
            }
        }

        return { header, steps };
    }

    /** Which checklists a person folded or opened in this tab, by conversation and header: a newer update keeps it. */
    const folds = new Map();

    /**
     * A thread's checklist in its conversation, as Claude's threads show theirs: a card at its newest update, with its
     * header and how many steps are done, then each step with its mark. A tap on the head folds it to that line; it
     * starts folded once every step is done.
     */
    function ChecklistCard({ args, streaming }) {
        const list = parseChecklist(args.text);
        const done = list.steps.filter((each) => each.state === "done").length;
        const finished = list.steps.length > 0 && done === list.steps.length;
        const key = `${pocket.conversationId() ?? ""}:${list.header}`;
        const [open, setOpen] = useState(() => folds.get(key) ?? !finished);

        if (list.steps.length === 0) {
            return streaming
                ? null
                : html`<div class="talaria-checklist muted small">Checklist</div>`;
        }

        const toggle = () => {
            folds.set(key, !open);
            setOpen(!open);
        };

        return html`<div class="talaria-checklist" data-open=${open ? "true" : "false"}>
            <button
                type="button"
                class="talaria-checklist-head"
                aria-expanded=${open}
                onClick=${toggle}
            >
                <span class="talaria-checklist-title">${list.header || "Progress"}</span>
                <span class="talaria-checklist-count">${done}/${list.steps.length}</span>
                <svg class="talaria-checklist-chevron" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                </svg>
            </button>
            ${
                open &&
                html`<ol class="talaria-checklist-steps">
                    ${list.steps.map(
                        (step, at) =>
                            html`<li key=${at} data-state=${step.state}>
                                <span class="talaria-checklist-mark" aria-hidden="true"></span>
                                <span>${step.text}</span>
                            </li>`,
                    )}
                </ol>`
            }
        </div>`;
    }

    /** One thread in the panel: its mark, title, and when; under it, its note, its checklist, or its newest words; its PR. */
    function ThreadRow({ thread, current, open }) {
        const line =
            thread.note ??
            (thread.checklist && !thread.resolved ? checklistLine(thread.checklist) : undefined) ??
            thread.preview;
        const pr = thread.pr ?? /^PR #(\d+)/.exec(thread.note ?? "")?.[1];

        return html`<button
            type="button"
            class=${`talaria-row ${thread.state === "resolved" ? "faded" : ""} ${current ? "selected" : ""}`}
            aria-current=${current ? "true" : undefined}
            data-state=${thread.state}
            onClick=${() => open(thread)}
        >
            <span class="talaria-row-mark"><${StateMark} state=${thread.state} /></span>
            <span class="talaria-row-body">
                <span class="talaria-row-top">
                    <span class="talaria-row-title">${thread.title ?? "Thread"}</span>
                    <time
                        class="talaria-row-when"
                        datetime=${new Date(thread.lastActive).toISOString()}
                        title=${new Date(thread.lastActive).toLocaleString()}
                        >${shortWhen(thread.lastActive)}</time
                    >
                </span>
                ${line && html`<span class="talaria-row-line">${line}</span>`}
                ${
                    pr !== undefined &&
                    html`<span class="talaria-row-pr">
                        <${Icon} path=${PR_PATH} size=${12} />#${pr}
                    </span>`
                }
            </span>
        </button>`;
    }

    /**
     * The Threads panel's list, after Claude's: a search box and a filter, then the threads by state in groups that
     * fold, each row a mark, a title, a line of what it said, and when. The project's memory is a button at the top.
     */
    function ThreadList({ project, current, open }) {
        const [query, setQuery] = useState("");
        const [filter, setFilter] = useState(kept.filter ?? "all");
        const [folded, setFolded] = useState(kept.folded ?? {});
        const [menu, setMenu] = useState(false);
        const words = query.trim().toLowerCase();
        const threads = (project.threads ?? []).filter(
            (each) =>
                (filter === "all" ||
                    (filter === "open" && each.state !== "resolved") ||
                    (filter === "attention" && PANEL_GROUPS[0][2].includes(each.state))) &&
                (words === "" ||
                    [each.title, each.note, each.preview].some((part) =>
                        part?.toLowerCase().includes(words),
                    )),
        );

        const pick = (next) => {
            setFilter(next);
            keep({ filter: next });
            setMenu(false);
        };

        const fold = (group) => {
            const next = { ...folded, [group]: !folded[group] };

            setFolded(next);
            keep({ folded: next });
        };

        return html`<div class="talaria-panel">
            <div class="talaria-panel-head">
                <label class="talaria-search">
                    <${Icon} name="search" size=${15} />
                    <input
                        type="search"
                        value=${query}
                        placeholder="Search threads"
                        aria-label="Search threads"
                        autocomplete="off"
                        data-1p-ignore
                        data-lpignore="true"
                        data-form-type="other"
                        onInput=${(event) => setQuery(event.currentTarget.value)}
                    />
                </label>
                <button
                    type="button"
                    class=${`icon-button talaria-filter ${filter === "all" ? "" : "set"} ${menu ? "on" : ""}`}
                    aria-label="Filter threads"
                    title="Filter threads"
                    aria-haspopup="menu"
                    aria-expanded=${menu}
                    onClick=${() => setMenu(!menu)}
                >
                    <${Icon} path=${FILTER_PATH} size=${18} />
                </button>
                ${
                    menu &&
                    html`<div class="talaria-menu talaria-filter-menu" role="menu">
                        ${FILTERS.map(
                            ([id, label]) =>
                                html`<button
                                    key=${id}
                                    type="button"
                                    role="menuitemradio"
                                    aria-checked=${filter === id}
                                    onClick=${() => pick(id)}
                                >
                                    ${label}
                                    ${filter === id && html`<${Icon} name="check" size=${15} />`}
                                </button>`,
                        )}
                    </div>`
                }
            </div>
            ${
                threads.length === 0 &&
                html`<p class="talaria-empty muted small">
                    ${
                        (project.threads ?? []).length === 0
                            ? "No threads yet. The coordinator starts them for the work."
                            : "No thread matches."
                    }
                </p>`
            }
            ${PANEL_GROUPS.map(([id, label, states]) => {
                const group = threads.filter((each) => states.includes(each.state));

                if (group.length === 0) {
                    return null;
                }

                // A search shows every match, folded or not.
                const shut = folded[id] === true && words === "";

                return html`<section key=${id} class=${`talaria-section talaria-section-${id}`}>
                    <button
                        type="button"
                        class="talaria-section-head"
                        aria-expanded=${!shut}
                        onClick=${() => fold(id)}
                    >
                        ${label} · ${group.length}
                        <${Icon} name="down" size=${14} />
                    </button>
                    ${
                        !shut &&
                        group.map(
                            (each) =>
                                html`<${ThreadRow}
                                    key=${each.id}
                                    thread=${each}
                                    current=${current === each.id}
                                    open=${open}
                                />`,
                        )
                    }
                </section>`;
            })}
        </div>`;
    }

    /** A project's memory files, in a sheet from the Threads panel's memory button. */
    function ProjectMemory({ level, name }) {
        return html`<div class="talaria-memory-wrap">
            ${
                name &&
                html`<p class="muted small">
                    Memory of <b>${name}</b>, kept by its coordinator and threads.
                </p>`
            }
            <${Memory} level=${level} title="project memory" alwaysOpen=${true} />
        </div>`;
    }

    /** What a project's row says of its threads: what waits on the person first. */
    function Counts({ project }) {
        const counts = countsOf(project);
        const asks = (counts.waiting ?? 0) + (counts.failed ?? 0);

        return html`${
            asks > 0 &&
            html`<span class="talaria-count talaria-ask" title="Threads waiting on you, or failed"
                >${asks}</span
            >`
        }${
            (counts.review ?? 0) > 0 &&
            html`<span class="talaria-count talaria-ready" title="Threads ready for review"
                >${counts.review}</span
            >`
        }${
            (counts.working ?? 0) > 0 &&
            html`<span
                class="talaria-working-dot"
                title="Threads at work"
                aria-label="At work"
            ></span>`
        }`;
    }

    /** Whether the sidebar's Projects section shows its projects ("0": folded under its head), kept per browser. */
    const PROJECTS_OPEN_KEY = "talaria-sidebar-projects-open";
    /** How many projects the sidebar shows before "Show more". */
    const PROJECTS_SHOWN = 5;

    const readProjectsOpen = () => {
        try {
            return localStorage.getItem(PROJECTS_OPEN_KEY) !== "0";
        } catch {
            return true;
        }
    };

    /** The top of the session list: PiP, then each active project; a tap opens it. Projects fold under their head. */
    function ProjectsNav() {
        const { data, failure: failed } = useProjects();
        const shown = useShown();
        const current = projectOf(data, shown);
        const projects = active(data);
        const [open, setOpen] = useState(readProjectsOpen);
        // The first few projects show; "Show more" shows the rest in the same scroll. The open one always shows.
        const [all, setAll] = useState(false);
        const capped = projects.length > PROJECTS_SHOWN;
        const listed =
            all || !capped
                ? projects
                : projects.filter(
                      (project, at) => at < PROJECTS_SHOWN || project.id === current?.id,
                  );

        const toggle = () => {
            try {
                localStorage.setItem(PROJECTS_OPEN_KEY, open ? "0" : "1");
            } catch {
                // Not kept where storage is blocked: it still folds for now.
            }

            setOpen(!open);
        };

        return html`<nav class="talaria-nav" aria-label="PiP and projects">
            <button
                type="button"
                class="talaria-nav-row talaria-nav-pip"
                onClick=${() => pocket.pip?.open?.()}
            >
                <${Icon} name="pip" size=${16} />
                <span class="talaria-nav-name">PiP</span>
            </button>
            <div class=${`talaria-nav-head ${open ? "" : "folded"}`}>
                <button
                    type="button"
                    class="talaria-nav-fold"
                    aria-expanded=${open}
                    title=${open ? "Hide projects" : "Show projects"}
                    onClick=${toggle}
                >
                    <span>Projects</span>
                    <${Icon} name="down" size=${11} />
                </button>
                <button
                    type="button"
                    class="talaria-nav-all"
                    title="All projects, and a new one"
                    aria-label="All projects, and a new one"
                    onClick=${() => pocket.openPage("projects")}
                >
                    <${Icon} name="plus" size=${14} />
                </button>
            </div>
            ${open && failed && !data && html`<div class="muted small">${failed}</div>`}
            ${
                open &&
                data &&
                projects.length === 0 &&
                html`<button
                    type="button"
                    class="talaria-nav-row muted"
                    onClick=${() => pocket.openPage("projects")}
                >
                    Make a project
                </button>`
            }
            ${(open ? listed : []).map(
                (project) =>
                    html`<button
                        key=${project.id}
                        type="button"
                        class=${`talaria-nav-row ${current?.id === project.id ? "on" : ""}`}
                        aria-current=${current?.id === project.id ? "true" : undefined}
                        title=${project.summary ?? project.name}
                        onClick=${() => pocket.openConversation(project.coordinator)}
                    >
                        ${
                            project.icon
                                ? html`<span class="talaria-nav-emoji" aria-hidden="true"
                                      >${project.icon}</span
                                  >`
                                : html`<${Icon} path=${PROJECTS_PATH} size=${15} />`
                        }
                        <span class="talaria-nav-text">
                            <span class="talaria-nav-name">${project.name}</span>
                            ${
                                project.paused !== undefined
                                    ? html`<span class="talaria-nav-summary">Paused</span>`
                                    : project.summary &&
                                      html`<span class="talaria-nav-summary"
                                          >${project.summary}</span
                                      >`
                            }
                        </span>
                        <${Counts} project=${project} />
                    </button>`,
            )}
            ${
                open &&
                capped &&
                html`<button
                    type="button"
                    class="talaria-nav-more"
                    aria-expanded=${all}
                    onClick=${() => setAll(!all)}
                >
                    ${all ? "Show less" : `Show ${projects.length - listed.length} more`}
                </button>`
            }
        </nav>`;
    }

    // ─── The thread the Threads panel shows, of this tab ───

    /**
     * `{ thread, helper? }` or `{ thread, subagent: { id, name } }`: a thread of the project, or one of its helpers or
     * subagents under it; null for the list.
     */
    let viewing = null;
    const viewers = new Set();

    const view = (next) => {
        viewing = next;

        for (const hear of viewers) {
            hear(next);
        }
    };

    // A thread's frame in the panel asked for one of its subagents (its subagents bar, a report's Open, a step's Open):
    // open it here, under the thread, as its ⋯ menu does, not in full view. The app goes there when nobody takes it.
    addEventListener("pocket-frame-subagent", (event) => {
        const { id, name, source } = event.detail ?? {};
        const frame = [...document.querySelectorAll(".talaria-thread-frame")].find(
            (each) => each.contentWindow === source,
        );

        if (viewing?.thread === undefined || frame === undefined || typeof id !== "number") {
            return;
        }

        event.preventDefault();
        view({ thread: viewing.thread, subagent: { id, name: name ?? "Subagent" } });
    });

    function useViewing() {
        const [now, setNow] = useState(viewing);

        useEffect(() => {
            viewers.add(setNow);

            return () => viewers.delete(setNow);
        }, []);

        return now;
    }

    /**
     * In a thread's ⋯ menu: its agent team (helpers it started, sessions of their own) and its subagents, every one,
     * running ones first, then done ones. Subagents come from the app's `GET /api/subagents` (the subagents board's
     * list), asked again every few seconds while the menu is open. Both open in the panel, under the thread, with Back to
     * it; the head's full-view button still takes either to full view.
     */
    function TeamList({ thread, helpers, close }) {
        const [agents, setAgents] = useState(null);

        useEffect(() => {
            let live = true;

            const load = () =>
                // The app's own route, as its tabs call it (the subagents board's list): no module route has it.
                fetch("/api/subagents", { headers: { "X-Pocket": "1" } })
                    .then((response) => (response.ok ? response.json() : Promise.reject()))
                    .then(
                        (all) => live && setAgents(all.filter((each) => each.id === thread.id)),
                        () => live && setAgents((was) => was ?? []),
                    );

            load();

            const timer = setInterval(load, 3000);

            return () => {
                live = false;
                clearInterval(timer);
            };
        }, [thread.id]);

        const rows = [
            ...helpers.map((each) => ({
                key: `h:${each.id}`,
                name: each.title ?? "Helper",
                kind: "helper",
                running: each.busy,
                note: each.busy ? "working" : each.resolved ? "archived" : "idle",
                at: 0,
                open: () => {
                    close();
                    view({ thread: thread.id, helper: each.id });
                },
            })),
            ...(agents ?? []).map((each) => ({
                key: `s:${each.conversationId}`,
                name: each.name,
                kind: "subagent",
                running: each.busy === true || each.waiting === true || each.reporting === true,
                note:
                    each.waiting === true
                        ? "waiting"
                        : each.busy === true
                          ? "working"
                          : each.reporting === true
                            ? "reporting"
                            : each.stopped === true
                              ? "stopped"
                              : each.failed === true
                                ? "failed"
                                : "done",
                at: Math.max(each.askedAt ?? 0, each.answeredAt ?? 0),
                open: () => {
                    close();
                    view({
                        thread: thread.id,
                        subagent: { id: each.conversationId, name: each.name ?? "Subagent" },
                    });
                },
            })),
        ].sort((a, b) => b.at - a.at);
        const running = rows.filter((row) => row.running);
        const finished = rows.filter((row) => !row.running);
        const row = (each) =>
            html`<button
                key=${each.key}
                type="button"
                role="menuitem"
                class=${`talaria-agent ${each.running ? "running" : ""}`}
                data-kind=${each.kind}
                onClick=${each.open}
            >
                <span class="talaria-agent-dot" aria-hidden="true"></span>
                <span class="talaria-agent-name">${each.name}</span>
                <span class="muted small">
                    ${each.kind === "helper" ? `helper · ${each.note}` : each.note}
                </span>
            </button>`;

        if (agents === null && helpers.length === 0) {
            return html`<div class="talaria-menu-head">Agents</div>
                <div class="talaria-menu-note muted small">Loading…</div>`;
        }

        if (rows.length === 0) {
            return html`<div class="talaria-menu-head">Agents</div>
                <div class="talaria-menu-note muted small">No subagents or helpers yet.</div>`;
        }

        return html`<div class="talaria-menu-head">Running · ${running.length}</div>
            ${
                running.length === 0
                    ? html`<div class="talaria-menu-note muted small">None running.</div>`
                    : running.map(row)
            }
            ${
                finished.length > 0 &&
                html`<div class="talaria-menu-head">Done · ${finished.length}</div>
                    ${finished.map(row)}`
            }`;
    }

    /**
     * A thread in the Threads panel, as Claude's projects show one: a head with Back, its title, a done check that
     * resolves it, a button that opens it in full view, and a ⋯ menu (reopen it, its helpers; a helper has none); then
     * the thread itself, in a frame of the app (`?frame=thread`): its conversation, and a box to steer it.
     */
    function ThreadView({ thread, helper, subagent }) {
        const [menu, setMenu] = useState(false);
        const [busy, setBusy] = useState(false);
        // A helper or a subagent of the thread, shown under it: Back goes to the thread, and it has no done or ⋯.
        const under = helper ?? (subagent && { id: subagent.id, title: subagent.name });
        const shown = under ?? thread;
        const helpers = thread.helpers ?? [];
        const back = () => view(under ? { thread: thread.id } : null);
        // Opened from its card in the coordinator's transcript, on a phone, where the panel covers the screen: back goes
        // to the coordinator, where the card was, not to the list of threads first.
        const toCard = viewing?.fromCard === true && !matchMedia(BESIDE).matches;

        // The browser's back (Safari's swipe, the back button) does what the head's Back does: to the threads, not
        // past the panel; from a helper, to its thread first. An older app has no `useBack`.
        if (typeof pocket.useBack === "function") {
            pocket.useBack(true, () => {
                view(null);

                if (toCard) {
                    pocket.closePanel();
                }
            });
            pocket.useBack(Boolean(under), () => view({ thread: thread.id }));
        }

        const archive = async (archived) => {
            setBusy(true);
            setMenu(false);

            try {
                await pocket.archiveConversation(thread.id, archived);
                await refresh();

                if (archived) {
                    view(null);
                }
            } catch (error) {
                pocket.notify("error", error.message);
            } finally {
                setBusy(false);
            }
        };

        return html`<div class="talaria-thread-view">
            <div class="talaria-thread-head">
                <button
                    type="button"
                    class="icon-button"
                    aria-label=${under ? `Back to ${thread.title}` : "Back to the threads"}
                    title="Back"
                    onClick=${back}
                >
                    <${Icon} name="back" size=${18} />
                </button>
                <span class="talaria-thread-name" title=${shown.title}>
                    ${under && html`<span class="muted">${thread.title} › </span>`}${shown.title}
                </span>
                ${
                    !under &&
                    !thread.resolved &&
                    html`<button
                        type="button"
                        class="icon-button talaria-done"
                        aria-label="Done: resolve this thread"
                        title="Done: resolve this thread"
                        disabled=${busy}
                        onClick=${() => void archive(true)}
                    >
                        <${Icon} name="check" size=${18} />
                    </button>`
                }
                <button
                    type="button"
                    class="icon-button talaria-full"
                    aria-label="Open in full view"
                    title="Open in full view"
                    onClick=${() => {
                        setMenu(false);
                        pocket.openConversation(shown.id);
                    }}
                >
                    <${Icon} name="fit" size=${18} />
                </button>
                ${
                    !under &&
                    html`<button
                        type="button"
                        class=${`icon-button ${menu ? "on" : ""}`}
                        aria-label="More"
                        title="More"
                        aria-haspopup="menu"
                        aria-expanded=${menu}
                        onClick=${() => setMenu(!menu)}
                    >
                        <${Icon} name="more" size=${18} />
                    </button>`
                }
                ${
                    menu &&
                    !under &&
                    html`<div class="talaria-menu" role="menu">
                        ${
                            !under &&
                            thread.resolved &&
                            html`<button
                                type="button"
                                role="menuitem"
                                disabled=${busy}
                                onClick=${() => void archive(false)}
                            >
                                Reopen this thread
                            </button>`
                        }
                        ${
                            !under &&
                            html`<${TeamList}
                                thread=${thread}
                                helpers=${helpers}
                                close=${() => setMenu(false)}
                            />`
                        }
                    </div>`
                }
            </div>
            <iframe
                key=${shown.id}
                class="talaria-thread-frame"
                src=${`/s/${shown.id}?frame=thread`}
                title=${shown.title ?? "Thread"}
            ></iframe>
        </div>`;
    }

    /** The project settings sheet, from the top bar of a project's coordinator (the owner's): `settings.js`. */
    const ProjectSettings = createProjectSettings(pocket, {
        useProjects,
        useShown,
        refresh,
        ago,
        projectOf,
    });

    /** Beside a project's coordinator or thread: its threads by state, and its memory; a thread opens here. */
    function ProjectPanel() {
        const { data, failure: failed } = useProjects();
        const shown = useShown();
        const viewingNow = useViewing();
        const project = projectOf(data, shown);
        const thread =
            viewingNow === null
                ? undefined
                : project?.threads.find((each) => each.id === viewingNow.thread);
        const helper =
            viewingNow?.helper === undefined
                ? undefined
                : thread?.helpers?.find((each) => each.id === viewingNow.helper);

        // A thread of another project, or gone: the list again.
        useEffect(() => {
            if (data !== null && viewingNow !== null && thread === undefined) {
                view(null);
            }
        }, [data, viewingNow, thread]);

        if (data === null) {
            return failed
                ? html`<div class="error-box">${failed}</div>
                      <button class="button" onClick=${() => void refresh()}>Try again</button>`
                : html`<${Loader} label="Reading the project" />`;
        }

        if (project === undefined) {
            return html`<p class="muted">
                This session is not part of a project. Open a project from the list, or make one on
                the Projects page.
            </p>`;
        }

        if (thread !== undefined) {
            return html`<${ThreadView}
                thread=${thread}
                helper=${helper}
                subagent=${viewingNow?.subagent}
            />`;
        }

        // A thread opens here, in the panel. The project's summary (its memory's first line) stays out: it is PiP's,
        // and the memory button opens the whole of it.
        return html`<${ThreadList}
            project=${project}
            current=${shown}
            open=${(thread) => view({ thread: thread.id })}
        />`;
    }

    /** The coordinator's project: its side panels show only beside it, and a thread in full view is a session's. */
    function useCoordinated() {
        const { data, failure: failed } = useProjects();
        const shown = useShown();
        const project = projectOf(data, shown);

        return {
            data,
            failed,
            project: project?.coordinator === shown ? project : undefined,
        };
    }

    /** What the panels show while the projects load, or failed to. */
    const waiting = (failed) =>
        failed
            ? html`<div class="error-box">${failed}</div>
                  <button class="button" onClick=${() => void refresh()}>Try again</button>`
            : html`<${Loader} label="Reading the project" />`;

    /** A section of the Context tab: its title, then what it holds. */
    function ContextSection({ title, action = null, children }) {
        return html`<section class="talaria-context-section">
            <div class="talaria-context-head">
                <h3>${title}</h3>
                ${action}
            </div>
            ${children}
        </section>`;
    }

    /** A folder's last name, for its row. */
    const baseName = (path) => path.replace(/\/+$/, "").split("/").pop() || path;

    /**
     * The Context tab: what the project works on, and its folders: its own first, then each one its threads may work
     * in, folded until opened, each a tree as the Files tab shows one (folders open, files open in the viewer).
     */
    function ContextPanel() {
        const { data, failed, project } = useCoordinated();
        const owner = pocket.me()?.role === "owner";

        if (data === null) {
            return waiting(failed);
        }

        if (project === undefined) {
            return html`<p class="muted">Open a project's coordinator to see its context.</p>`;
        }

        const edit =
            owner &&
            html`<button
                type="button"
                class="link talaria-context-edit"
                onClick=${() => pocket.openSheet("project-settings")}
            >
                Edit
            </button>`;
        const paths = project.paths ?? [project.folder];
        const roots = paths.map((path, index) => ({
            path,
            label: index === 0 ? "Project folder" : baseName(path),
        }));

        return html`<div class="talaria-panel talaria-context">
            ${
                project.goal &&
                html`<${ContextSection} title="Working on" action=${edit}>
                    <p class="talaria-context-text">${project.goal}</p>
                <//>`
            }
            ${
                typeof pocket.FolderTree === "function"
                    ? html`<${pocket.FolderTree}
                          roots=${roots}
                          storage=${`project:${project.id}`}
                          action=${edit}
                      />`
                    : html`<${ContextSection} title="Folders" action=${edit}>
                          <ul class="talaria-context-list">
                              ${paths.map(
                                  (where) =>
                                      html`<li key=${where}>
                                          <span class="mono small">${where}</span>
                                      </li>`,
                              )}
                          </ul>
                      <//>`
            }
        </div>`;
    }

    /** What an artifact is, in a word: a deck, a page, a document, or an image. */
    const artifactKind = (entry) =>
        entry.kind === "deck"
            ? "Deck"
            : entry.type === "markdown"
              ? "Document"
              : entry.type === "svg"
                ? "Image"
                : "Page";

    /**
     * The Artifacts tab: every artifact the project made (its coordinator's, its threads', and their helpers'), newest
     * first, as cards with a small preview of the page. A tap opens it in the session that made it.
     */
    function ArtifactsPanel() {
        const { data, failed, project } = useCoordinated();
        const [list, setList] = useState(null);
        const [error, setError] = useState(null);
        const id = project?.id;
        // Read again as the project's threads move: a thread that published says so in its report.
        const stamp = project?.lastActive;

        useEffect(() => {
            if (id === undefined) {
                return undefined;
            }

            let live = true;

            pocket.api(`projects/${encodeURIComponent(id)}/artifacts`).then(
                (found) => {
                    if (live) {
                        setList(found.artifacts ?? []);
                        setError(null);
                    }
                },
                (failure) => live && setError(failure.message),
            );

            return () => {
                live = false;
            };
        }, [id, stamp]);

        if (data === null) {
            return waiting(failed);
        }

        if (project === undefined) {
            return html`<p class="muted">Open a project's coordinator to see its artifacts.</p>`;
        }

        return html`<div class="talaria-panel talaria-artifacts">
            ${error && html`<div class="error-box">${error}</div>`}
            ${list === null && !error && html`<${Loader} label="Looking for artifacts" />`}
            ${
                list?.length === 0 &&
                html`<p class="talaria-empty muted small">
                    No artifacts yet. Pages, documents, and decks the project's threads make show
                    here.
                </p>`
            }
            <div class="talaria-artifact-grid">
                ${(list ?? []).map(
                    (entry) =>
                        html`<button
                            key=${`${entry.session}:${entry.id}`}
                            type="button"
                            class="talaria-artifact"
                            title=${`${entry.title} · v${entry.current}`}
                            onClick=${() => pocket.openArtifact(entry)}
                        >
                            <span class="talaria-artifact-preview" aria-hidden="true">
                                <iframe
                                    src=${`/a/${entry.session}/${encodeURIComponent(entry.id)}/${entry.current}`}
                                    sandbox="allow-scripts"
                                    loading="lazy"
                                    tabindex="-1"
                                    title=""
                                ></iframe>
                            </span>
                            <span class="talaria-artifact-text">
                                <span class="talaria-artifact-title">${entry.title}</span>
                                <span class="talaria-artifact-when muted small">
                                    ${shortWhen(entry.updatedAt)}
                                </span>
                            </span>
                            <span class="talaria-artifact-from muted small">
                                ${`${artifactKind(entry)} · ${entry.role === "coordinator" ? "Coordinator" : entry.sessionTitle}`}
                            </span>
                        </button>`,
                )}
            </div>
        </div>`;
    }

    /** Chips on a session's row and on PiP's cards: a project's coordinator, or one of its threads. */
    function chipsOf(session) {
        const project = projectOf(latest, session.id);

        if (project === undefined) {
            return [];
        }

        if (project.coordinator === session.id) {
            const open = project.threads.filter((each) => each.state !== "resolved").length;
            const counts = countsOf(project);
            const asks = (counts.waiting ?? 0) + (counts.failed ?? 0);

            return [
                { label: "Project" },
                ...(open > 0 ? [{ label: `${open} open thread${open === 1 ? "" : "s"}` }] : []),
                ...(asks > 0 ? [{ label: `${asks} waiting on you` }] : []),
            ];
        }

        return [{ label: `Thread of ${project.name}` }];
    }

    const chips =
        typeof pocket.sessionChips === "function"
            ? pocket.sessionChips({ id: "projects", chips: chipsOf })
            : null;

    /** A thread's state as the cards of linked sessions show it: its words, and the tone of its color. */
    const STATUS = {
        waiting: ["waiting on you", "waiting"],
        failed: ["failed", "failed"],
        working: ["working", "working"],
        "pr-closed": ["PR closed", "failed"],
        review: ["ready for review", "review"],
        "pr-open": ["PR open", "open"],
        idle: ["idle", "quiet"],
        resolved: ["resolved", "done"],
    };

    /** Where a thread stands, on its cards in the coordinator's transcript and in its list of linked sessions. */
    function statusOf(session) {
        const thread = projectOf(latest, session.id)?.threads.find(
            (each) => each.id === session.id,
        );
        const [label, tone] = STATUS[thread?.state] ?? [];

        if (label === undefined) {
            return null;
        }

        // A PR's number says more than "PR open", where the note has it.
        const pr = /^PR #(\d+)/.exec(thread.note ?? "")?.[1];

        return {
            label: pr !== undefined && thread.state === "pr-open" ? `PR #${pr} open` : label,
            tone,
            title: thread.note ?? label,
        };
    }

    /**
     * A thread's card in its coordinator's transcript (Open, or its head) opens the thread in the Threads panel, beside
     * the coordinator where there is room, else over it; full view is a button in the panel. Anything else, or from
     * anywhere else, opens as before.
     */
    function openOf(session) {
        const project = projectOf(latest, session.id);

        if (
            project === undefined ||
            project.coordinator !== pocket.conversationId() ||
            !project.threads.some((each) => each.id === session.id)
        ) {
            return false;
        }

        view({ thread: session.id, fromCard: true });
        pocket.openPanel("project");

        return true;
    }

    const status =
        typeof pocket.sessionStatus === "function"
            ? pocket.sessionStatus({
                  id: "threads",
                  status: statusOf,
                  ...(typeof pocket.panel === "function" ? { open: openOf } : {}),
              })
            : null;

    // How the coordinator's calls show: one that starts or messages a thread is a card of that thread, in its place.
    if (typeof pocket.toolCall === "function") {
        const words = (value) => (typeof value === "string" ? value : "");
        const LABELS = {
            start: "start thread",
            send: "message thread",
            list: "list threads",
            read: "read thread",
            resolve: "resolve thread",
            reopen: "reopen thread",
            coordinator: "message the coordinator",
            status: "set status",
            checklist: "update checklist",
            title: "rename thread",
        };

        pocket.toolCall({
            tool: "project_thread",
            icon: "fork",
            label: (args) => LABELS[args.action] ?? "threads",
            subject: (args) =>
                [
                    args.action === "start" || (args.action === "title" && !args.to)
                        ? words(args.title)
                        : words(args.to),
                    args.action === "checklist"
                        ? (words(args.text)
                              .split("\n")
                              .find((line) => /^\s*✱/.test(line))
                              ?.trim() ?? "")
                        : args.action === "title" && args.to
                          ? words(args.title)
                          : words(args.message) || words(args.note),
                ]
                    .filter((part) => part !== "")
                    .join(" · "),
            // A thread's checklist shows in its conversation as a card, at its newest update.
            card: (args) => (args.action === "checklist" ? "checklist" : undefined),
            Card: ChecklistCard,
            summary: (args) =>
                args.action === "start"
                    ? { verb: "started", noun: "thread" }
                    : args.action === "send"
                      ? { verb: "messaged", noun: "thread", by: "to" }
                      : args.action === "resolve"
                        ? { verb: "resolved", noun: "thread", by: "to" }
                        : { verb: "checked threads" },
            // Its result names the thread it started: "Started thread session-… in …".
            session: (args, result) => {
                if (args.action === "start") {
                    if (result?.isError) {
                        return null;
                    }

                    const address = /^Started thread (\S+) /.exec(result?.text ?? "")?.[1];

                    return { kicker: "Started thread", ...(address ? { address } : {}) };
                }

                if (args.action === "send" && typeof args.to === "string") {
                    return { kicker: "Messaged thread", address: args.to };
                }

                return null;
            },
        });
    }

    // The projects' sessions are reached from the projects above the list: the list leaves them out until this is off.
    if (typeof pocket.sessionFilter === "function") {
        filter = pocket.sessionFilter({
            id: "project-sessions",
            title: "Hide the sessions of projects (they are under Projects above)",
            iconPath: PROJECTS_PATH,
            match: (session) => keeps(session),
            run: () => {
                hiding = !hiding;
                filter.update({ match: hiding ? (session) => keeps(session) : null });
            },
        });
    }

    pocket.style("style.css");

    if (typeof pocket.sidebar === "function") {
        pocket.sidebar({ id: "projects", title: "Projects", component: ProjectsNav });
    }

    /** The project's panels have the dock to themselves beside its coordinator, and are not there elsewhere. */
    const coordinatorTab = () =>
        projectOf(latest, pocket.conversationId())?.coordinator === pocket.conversationId()
            ? "only"
            : false;

    if (typeof pocket.panel === "function") {
        pocket.panel({
            id: "project",
            title: "Threads",
            iconPath: PROJECTS_PATH,
            component: ProjectPanel,
            // Beside a project's coordinator, the dock is the project's: Threads, Context, and Artifacts, and no Files,
            // Changes, Browser, or Design. A thread in full view is a session like any other, with a session's dock.
            tab: coordinatorTab,
            topbar: false,
        });
        pocket.panel({
            id: "project-context",
            title: "Context",
            iconPath: MEMORY_PATH,
            component: ContextPanel,
            tab: coordinatorTab,
            topbar: false,
        });
        pocket.panel({
            id: "project-artifacts",
            title: "Artifacts",
            iconPath: ARTIFACTS_PATH,
            component: ArtifactsPanel,
            tab: coordinatorTab,
            topbar: false,
        });

        // A project's coordinator opens with its threads beside it, where there is room; once a tab, for each.
        const opened = new Set();

        pocket.onConversation((id) => {
            if (id === null || opened.has(id) || !matchMedia(BESIDE).matches) {
                return;
            }

            void refresh().then(() => {
                if (latest?.projects.some((project) => project.coordinator === id)) {
                    opened.add(id);

                    if (pocket.conversationId() === id) {
                        pocket.openPanel("project");
                    }
                }
            });
        });
    }

    pocket.sheet({ id: "project-memory", title: "Project memory", component: ProjectMemory });
    pocket.sheet({ id: "new-project", title: "New project", component: NewProjectSheet });
    pocket.sheet({ id: "your-memory", title: "Your memory", component: YourMemory });

    // Project settings: a button in the top bar of a project's coordinator, for the owner only.
    pocket.sheet({
        id: "project-settings",
        title: "Project settings",
        component: ProjectSettings,
        wide: true,
    });

    if (typeof pocket.topbar === "function" && pocket.me()?.role === "owner") {
        pocket.topbar({
            id: "project-settings",
            title: "Project settings",
            iconPath: GEAR_PATH,
            sheet: "project-settings",
        });

        // Shown only on a coordinator: elsewhere a CSS class keeps it out (`style.css`).
        const mark = () => {
            const here = latest?.projects.some(
                (project) => project.coordinator === pocket.conversationId(),
            );

            document.documentElement.toggleAttribute("data-talaria-coordinator", Boolean(here));
        };

        hearers.add(mark);
        pocket.onConversation(() => mark());
        void refresh().then(mark);
    }

    // The page draws its own title, search, sort, and New project, as Claude's does (`header: false`).
    pocket.page({ id: "projects", title: "Projects", component: Projects, header: false });
    pocket.rail({ id: "projects", title: "Projects", iconPath: PROJECTS_PATH, page: "projects" });
    pocket.launcher({
        id: "projects",
        label: "Projects",
        detail: "Open a project's coordinator, or make a project",
        iconPath: PROJECTS_PATH,
        keywords: ["project", "coordinator", "thread"],
        page: "projects",
    });
    pocket.launcher({
        id: "your-memory",
        label: "Your memory",
        detail: "What PiP keeps about you, across projects",
        iconPath: MEMORY_PATH,
        keywords: ["memory", "pip", "remember"],
        sheet: "your-memory",
    });

    if (typeof pocket.menu === "function") {
        pocket.menu({ id: "your-memory", label: "Your memory", sheet: "your-memory" });
    }
}
