// Project settings, as Claude's Project settings has them: sections on the left (General, Memory, Environment, Usage,
// Advanced), the open one's settings on the right, as rows with a name, a line on what it does, and a control. It uses
// the app's own Settings classes (`settings-*` in `web/style.css`), and only `pocket`.

/** Lucide's icons for the sections and buttons. */
const PATHS = {
    general:
        "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z",
    memory: "M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4 M17.6 6.5a3 3 0 0 0 .4-1.4 M6 5.1a3 3 0 0 0 .4 1.4 M3.5 10.9a4 4 0 0 1 .6-.4 M19.9 10.5a4 4 0 0 1 .6.4 M6 18a4 4 0 0 1-2-.5 M20 17.5a4 4 0 0 1-2 .5",
    environment: "M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z",
    usage: "M3 3v16a2 2 0 0 0 2 2h16 M19 9l-5 5-4-4-3 3",
    advanced:
        "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z",
    trash: "M3 6h18 M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6 M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2 M10 11v6 M14 11v6",
    moon: "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z",
    play: "M6 3l14 9-14 9V3z",
    folder: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
    branch: "M6 3v12 M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M18 9a9 9 0 0 1-9 9",
    key: "M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z M16.5 7.5h.01",
    up: "M12 19V5 M5 12l7-7 7 7",
    copy: "M8 8h12v12H8z M4 16V4h12",
    projects:
        "M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z M8 10v4 M12 10v2 M16 10v6",
};

const SECTIONS = [
    ["general", "General"],
    ["memory", "Memory"],
    ["environment", "Environment"],
    ["usage", "Usage"],
    ["advanced", "Advanced"],
];

/** Icons a project may take, as Claude's picker offers a handful. */
const ICONS = [
    "🚀",
    "🧠",
    "🛠️",
    "📚",
    "🔬",
    "🧪",
    "📈",
    "🎨",
    "🗂️",
    "💡",
    "🌱",
    "🔥",
    "⚡",
    "🌍",
    "🎯",
    "📝",
    "🤖",
    "🧩",
    "🏠",
    "💼",
    "🎵",
    "📷",
    "🧭",
    "🛰️",
];

const MAX_GOAL = 8_000;
const MAX_INSTRUCTIONS = 16_000;
const SHOWN_THREADS = 6;

/** A count as Claude's Usage says it: 933.1M, 13.5K, 23. */
export function compact(value) {
    const abs = Math.abs(value);
    const cut = (n, unit) => `${(Math.round(n * 10) / 10).toString()}${unit}`;

    if (abs >= 1e9) {
        return cut(value / 1e9, "B");
    }

    if (abs >= 1e6) {
        return cut(value / 1e6, "M");
    }

    if (abs >= 1e3) {
        return cut(value / 1e3, "K");
    }

    return String(value);
}

/** How much of its room a field's text takes: "295 / 16,000". */
const counted = (text, max) => `${text.length.toLocaleString()} / ${max.toLocaleString()}`;

/** A share as a whole percent. */
const percent = (share) => `${Math.round(share * 100)}%`;

/** The settings sheet's component, made with the projects module's own hooks. */
export function createProjectSettings(pocket, { useProjects, useShown, refresh, ago, projectOf }) {
    const { html, useEffect, useRef, useState, Loader, Icon, Switch } = pocket;

    /** A row: its name and what it does on the left, its control on the right. */
    function Row({ title, detail = "", children = null, className = "" }) {
        return html`<div class=${`settings-row ${className}`}>
            <div class="settings-row-text">
                <span class="settings-row-title">${title}</span>
                ${detail && html`<span class="settings-row-detail">${detail}</span>`}
            </div>
            ${children && html`<div class="settings-row-control">${children}</div>`}
        </div>`;
    }

    /** Run `work`, showing its failure in `setError`; true when it went through. */
    const attempt = async (work, setError) => {
        setError(null);

        try {
            await work();

            return true;
        } catch (failure) {
            setError(failure.message);

            return false;
        }
    };

    /** A text field kept as a draft, saved when it loses focus (or Enter, on one line). */
    function useDraft(value, save) {
        const [draft, setDraft] = useState(value ?? "");
        const [state, setState] = useState("");
        const editing = useRef(false);

        // What the server says wins, unless the person is typing.
        useEffect(() => {
            if (!editing.current) {
                setDraft(value ?? "");
            }
        }, [value]);

        const commit = async () => {
            editing.current = false;

            if (draft === (value ?? "")) {
                return;
            }

            setState("saving");

            try {
                await save(draft);
                setState("saved");
            } catch (failure) {
                setState(failure.message);
            }
        };

        return {
            draft,
            state,
            onInput: (event) => {
                editing.current = true;
                setDraft(event.currentTarget.value);
            },
            onBlur: () => void commit(),
        };
    }

    /** Saved, saving, or a failure: what a field's save did. */
    function SaveState({ state }) {
        if (state === "") {
            return null;
        }

        return html`<span
            class=${`talaria-ps-state ${state === "saved" || state === "saving" ? "muted" : "error-text"}`}
            role="status"
        >
            ${state === "saving" ? "Saving…" : state === "saved" ? "Saved" : state}
        </span>`;
    }

    // ─── General ───

    function IconPicker({ project, save }) {
        const [open, setOpen] = useState(false);

        return html`<div class="talaria-ps-icon-wrap">
            <button
                type="button"
                class="talaria-ps-icon"
                aria-label="Change the icon"
                aria-haspopup="true"
                aria-expanded=${open}
                title="Change the icon"
                onClick=${() => setOpen(!open)}
            >
                ${project.icon ?? html`<${Icon} path=${PATHS.projects} size=${16} />`}
            </button>
            ${
                open &&
                html`<div class="talaria-ps-icons" role="menu">
                    ${ICONS.map(
                        (each) =>
                            html`<button
                                key=${each}
                                type="button"
                                role="menuitem"
                                class=${project.icon === each ? "on" : ""}
                                onClick=${() => {
                                    setOpen(false);
                                    void save(each);
                                }}
                            >
                                ${each}
                            </button>`,
                    )}
                    <button
                        type="button"
                        role="menuitem"
                        class="talaria-ps-icons-none"
                        onClick=${() => {
                            setOpen(false);
                            void save(null);
                        }}
                    >
                        None
                    </button>
                </div>`
            }
        </div>`;
    }

    /** Whether a model is one a search finds: each word in its provider/id or name. */
    const findsModel = (model, query) => {
        const haystack = `${model.spec} ${model.name}`.toLowerCase();

        return query
            .trim()
            .toLowerCase()
            .split(/\s+/)
            .every((word) => haystack.includes(word));
    };

    /**
     * A model list that opens under its button with a search box on top, as the model picker over the message box has:
     * typing narrows it, arrows and Enter pick, Esc or a click outside closes it.
     */
    function ModelSelect({ role, choice, models, providers, known, unset, change }) {
        const [open, setOpen] = useState(false);
        const [query, setQuery] = useState("");
        const [active, setActive] = useState(0);
        const box = useRef(null);
        const list = useRef(null);
        const current = models.find((each) => each.spec === choice?.model);
        const label = choice === null ? unset : (current?.name ?? choice.model);
        // What the list offers now, in order: "unset" first while there is no search, then each provider's matches.
        const groups = [...providers]
            .map(([provider, each]) => [provider, each.filter((model) => findsModel(model, query))])
            .filter(([, each]) => each.length > 0);
        const options = [
            ...(query.trim() === "" ? [{ spec: "", name: unset }] : []),
            ...(!known && query.trim() === "" ? [{ spec: choice.model, name: choice.model }] : []),
            ...groups.flatMap(([, each]) => each),
        ];
        const at = Math.max(0, Math.min(active, options.length - 1));

        useEffect(() => {
            if (!open) {
                return undefined;
            }

            const away = (event) => {
                if (!box.current?.contains(event.target)) {
                    setOpen(false);
                }
            };

            document.addEventListener("pointerdown", away, true);

            return () => document.removeEventListener("pointerdown", away, true);
        }, [open]);

        useEffect(() => {
            list.current
                ?.querySelector(`[data-index="${String(at)}"]`)
                ?.scrollIntoView({ block: "nearest" });
        }, [at, open]);

        const pick = (spec) => {
            setOpen(false);
            setQuery("");

            if (spec !== (choice?.model ?? "")) {
                change(spec === "" ? null : { model: spec });
            }
        };

        const keys = (event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                setActive(
                    (at + (event.key === "ArrowDown" ? 1 : -1) + options.length) %
                        Math.max(1, options.length),
                );
            } else if (event.key === "Enter") {
                event.preventDefault();

                if (options[at] !== undefined) {
                    pick(options[at].spec);
                }
            } else if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                setOpen(false);
            }
        };

        const option = (model) => {
            const index = options.indexOf(model);
            const on = (choice?.model ?? "") === model.spec;

            return html`<button
                key=${model.spec || "unset"}
                type="button"
                role="option"
                aria-selected=${on}
                data-index=${index}
                class=${`talaria-ps-option${index === at ? " active" : ""}${on ? " on" : ""}`}
                onPointerMove=${() => setActive(index)}
                onClick=${() => pick(model.spec)}
            >
                ${model.name}
            </button>`;
        };

        return html`<div class="talaria-ps-select" ref=${box}>
            <button
                type="button"
                class="talaria-ps-select-button"
                aria-label=${`${role} model`}
                aria-haspopup="listbox"
                aria-expanded=${open}
                onClick=${() => {
                    setActive(0);
                    setOpen(!open);
                }}
            >
                <span>${label}</span>
                <${Icon} path="M6 9l6 6 6-6" size=${14} />
            </button>
            ${
                open &&
                html`<div class="talaria-ps-select-pop">
                    <label class="search">
                        <${Icon} name="search" size=${15} />
                        <input
                            placeholder="Find a model"
                            aria-label=${`Find a model for ${role}`}
                            value=${query}
                            onInput=${(event) => {
                                setQuery(event.currentTarget.value);
                                setActive(0);
                            }}
                            onKeyDown=${keys}
                            ref=${(input) => input?.focus()}
                        />
                    </label>
                    <div class="talaria-ps-select-list" role="listbox" ref=${list}>
                        ${options.length === 0 && html`<p class="muted small">No model matches.</p>`}
                        ${query.trim() === "" && option(options[0])}
                        ${!known && query.trim() === "" && option(options[1])}
                        ${groups.map(
                            ([provider, each]) =>
                                html`<div key=${provider} role="group" aria-label=${provider}>
                                    <div class="talaria-ps-select-group">${provider}</div>
                                    ${each.map((model) => option(model))}
                                </div>`,
                        )}
                    </div>
                </div>`
            }
        </div>`;
    }

    /** One model choice: a model, and its thinking level, saved as they change. */
    function ModelPicker({ role, choice, models, unset, change }) {
        const providers = new Map();

        for (const each of models) {
            const provider = each.spec.slice(0, Math.max(0, each.spec.indexOf("/"))) || "Other";

            providers.set(provider, [...(providers.get(provider) ?? []), each]);
        }

        const known = choice === null || models.some((each) => each.spec === choice.model);
        const levels =
            choice === null
                ? []
                : (models.find((each) => each.spec === choice.model)?.levels ?? []);

        return html`<div class="talaria-ps-model">
            <${ModelSelect}
                role=${role}
                choice=${choice}
                models=${models}
                providers=${providers}
                known=${known}
                unset=${unset}
                change=${change}
            />
            <select
                aria-label=${`${role} thinking`}
                disabled=${choice === null || levels.length === 0}
                value=${choice?.thinking ?? ""}
                onChange=${(event) =>
                    change({ ...choice, thinking: event.currentTarget.value || undefined })}
            >
                <option value="">Default</option>
                ${levels.map(
                    (level) => html`<option key=${level} value=${level}>${level}</option>`,
                )}
            </select>
        </div>`;
    }

    function General({ project, api, close }) {
        const [error, setError] = useState(null);
        const [models, setModels] = useState(null);
        const [modelState, setModelState] = useState("");
        const [confirm, setConfirm] = useState(false);
        const [busy, setBusy] = useState(false);
        const name = useDraft(project.name, (value) => api("general", { name: value }));
        const goal = useDraft(project.goal, (value) => api("general", { goal: value }));

        useEffect(() => {
            pocket
                .api("models")
                .then((data) => setModels(data.models))
                .catch((failure) => setError(failure.message));
        }, []);

        const changeModel = async (role, next) => {
            const levels = models?.find((each) => each.spec === next?.model)?.levels ?? [];
            const clean =
                next === null
                    ? null
                    : {
                          model: next.model,
                          ...(next.thinking && levels.includes(next.thinking)
                              ? { thinking: next.thinking }
                              : {}),
                      };
            const draft = {
                coordinator: project.models?.coordinator ?? null,
                threads: project.models?.threads ?? null,
                subagents: project.models?.subagents ?? null,
                explore: project.models?.explore ?? null,
                [role]: clean,
            };

            setModelState("saving");

            try {
                await pocket.api(`projects/${encodeURIComponent(project.id)}/models`, draft);
                setModelState("saved");
                void refresh();
            } catch (failure) {
                setModelState(failure.message);
            }
        };

        const archive = () =>
            attempt(async () => {
                const archived = project.status !== "archived";

                setBusy(true);

                try {
                    await pocket.archiveConversation(project.coordinator, archived);
                    await api("state", { archived });
                    await refresh();
                } finally {
                    setBusy(false);
                }
            }, setError);

        const remove = () =>
            attempt(async () => {
                setBusy(true);

                try {
                    // Every session of the project is archived first, as the list's Archive does, then they go.
                    const ids = [
                        ...project.threads.flatMap((each) => [
                            ...(each.helpers ?? []).map((helper) => helper.id),
                            each.id,
                        ]),
                        project.coordinator,
                    ];

                    for (const id of ids) {
                        await pocket.archiveConversation(id, true);
                    }

                    const done = await api("delete", {});

                    close();
                    pocket.notify(
                        done.kept?.length ? "warning" : "info",
                        done.kept?.length
                            ? `Deleted ${project.name}; ${done.kept.length} of its sessions could not be removed and stay archived.`
                            : `Deleted ${project.name}. Its memory and files were moved to ${done.folder}.`,
                    );
                    await refresh();
                } finally {
                    setBusy(false);
                }
            }, setError);

        return html`${error && html`<div class="error-box">${error}</div>`}
            <div class="settings-rows">
                <${Row} title="Name and icon">
                    <div class="talaria-ps-name">
                        <${IconPicker}
                            project=${project}
                            save=${(icon) =>
                                attempt(async () => {
                                    await api("general", { icon });
                                    await refresh();
                                }, setError)}
                        />
                        <input
                            aria-label="Project name"
                            value=${name.draft}
                            maxlength="80"
                            onInput=${name.onInput}
                            onBlur=${name.onBlur}
                            onKeyDown=${(event) => event.key === "Enter" && event.currentTarget.blur()}
                        />
                    </div>
                <//>
            </div>
            <${SaveState} state=${name.state} />
            <div class="talaria-ps-field">
                <label class="settings-row-title" for="talaria-ps-goal"
                    >What do you want to work on?</label
                >
                <textarea
                    id="talaria-ps-goal"
                    rows="4"
                    maxlength=${MAX_GOAL}
                    placeholder="Redesign onboarding so more new users finish setup"
                    value=${goal.draft}
                    onInput=${goal.onInput}
                    onBlur=${goal.onBlur}
                ></textarea>
                <div class="talaria-ps-count">
                    <${SaveState} state=${goal.state} />
                    <span class="muted small"> ${counted(goal.draft, MAX_GOAL)} </span>
                </div>
            </div>
            <div class="settings-label">Models</div>
            ${
                models === null
                    ? html`<${Loader} label="Reading the models" />`
                    : html`<div class="settings-rows">
                          <${Row} title="Coordinator" detail="Takes effect at once.">
                              <${ModelPicker}
                                  role="Coordinator"
                                  choice=${project.models?.coordinator ?? null}
                                  models=${models}
                                  unset="As it runs now"
                                  change=${(next) => changeModel("coordinator", next)}
                              />
                          <//>
                          <${Row}
                              title="Threads"
                              detail="New threads start on it; the coordinator can still pick another for one thread."
                          >
                              <${ModelPicker}
                                  role="Threads"
                                  choice=${project.models?.threads ?? null}
                                  models=${models}
                                  unset="Same as the coordinator"
                                  change=${(next) => changeModel("threads", next)}
                              />
                          <//>
                          <${Row}
                              title="Subagents"
                              detail="Helpers that threads start for review, planning, or other work run on it unless a thread picks another."
                          >
                              <${ModelPicker}
                                  role="Subagents"
                                  choice=${project.models?.subagents ?? null}
                                  models=${models}
                                  unset="Same as their thread"
                                  change=${(next) => changeModel("subagents", next)}
                              />
                          <//>
                          <${Row}
                              title="Explore"
                              detail="Read-only search helpers (explore). A fast model suits them."
                          >
                              <${ModelPicker}
                                  role="Explore"
                                  choice=${project.models?.explore ?? null}
                                  models=${models}
                                  unset="Same as subagents"
                                  change=${(next) => changeModel("explore", next)}
                              />
                          <//>
                      </div>`
            }
            <${SaveState} state=${modelState} />
            <div class="settings-rows talaria-ps-ruled">
                <${Row}
                    title="Continue threads automatically when usage limits reset"
                    detail="Off: a thread that meets a usage limit stops, instead of waiting for it to reset."
                >
                    <${Switch}
                        on=${project.autoContinue !== false}
                        label="Continue threads automatically when usage limits reset"
                        onChange=${() =>
                            attempt(async () => {
                                await api("general", {
                                    autoContinue: project.autoContinue === false,
                                });
                                await refresh();
                            }, setError)}
                    />
                <//>
                <${Row}
                    title=${project.status === "archived" ? "Unarchive project" : "Archive project"}
                    detail=${
                        project.status === "archived"
                            ? "It is archived: out of the sidebar. Bring it back."
                            : "Take it out of the sidebar. Its threads and memory stay."
                    }
                >
                    <button type="button" class="button small" disabled=${busy} onClick=${archive}>
                        <${Icon} name="archive" size=${16} />
                        ${project.status === "archived" ? "Unarchive" : "Archive"}
                    </button>
                <//>
            </div>
            <div class="settings-label">Danger zone</div>
            <div class="settings-rows">
                <${Row}
                    title="Delete project"
                    detail="Remove this project and all of its threads from the app. This can’t be undone. Its memory and files are moved aside, not erased."
                >
                    ${
                        confirm
                            ? html`<button
                                      type="button"
                                      class="button small"
                                      disabled=${busy}
                                      onClick=${() => setConfirm(false)}
                                  >
                                      Cancel
                                  </button>
                                  <button
                                      type="button"
                                      class="button small talaria-ps-danger"
                                      disabled=${busy}
                                      onClick=${remove}
                                  >
                                      ${busy ? "Deleting…" : "Delete for good"}
                                  </button>`
                            : html`<button
                                  type="button"
                                  class="button small talaria-ps-danger"
                                  onClick=${() => setConfirm(true)}
                              >
                                  <${Icon} path=${PATHS.trash} size=${16} />
                                  Delete
                              </button>`
                    }
                <//>
            </div>`;
    }

    // ─── Memory ───

    function MemoryFileRow({ file, open, onOpen }) {
        return html`<button
            type="button"
            class=${`talaria-ps-file ${open ? "on" : ""}`}
            aria-expanded=${open}
            onClick=${onOpen}
        >
            <span class="talaria-ps-file-name">${file.name}</span>
            <span class="talaria-ps-file-preview muted">${file.preview ?? ""}</span>
            <span class="talaria-ps-file-when muted">Updated ${ago(file.at)}</span>
        </button>`;
    }

    /** A memory file, open to change or delete. */
    function MemoryEditor({ project, name, done }) {
        const base = `memory/${encodeURIComponent(project.id)}/${encodeURIComponent(name)}`;
        const [file, setFile] = useState(null);
        const [draft, setDraft] = useState("");
        const [error, setError] = useState(null);
        const [busy, setBusy] = useState(false);

        useEffect(() => {
            pocket
                .api(base)
                .then((found) => {
                    setFile(found);
                    setDraft(found.text);
                })
                .catch((failure) => setError(failure.message));
        }, [base]);

        const save = (remove) =>
            attempt(async () => {
                setBusy(true);

                try {
                    await pocket.api(
                        base,
                        remove
                            ? { delete: true, version: file.version }
                            : { text: draft, version: file.version },
                    );
                    done();
                } finally {
                    setBusy(false);
                }
            }, setError);

        return html`<div class="talaria-ps-editor">
            ${error && html`<div class="error-box">${error}</div>`}
            ${
                file === null
                    ? !error && html`<${Loader} label="Reading the file" />`
                    : html`<textarea
                              rows="12"
                              spellcheck=${false}
                              value=${draft}
                              aria-label=${name}
                              onInput=${(event) => setDraft(event.currentTarget.value)}
                          ></textarea>
                          <div class="talaria-ps-actions">
                              <button
                                  type="button"
                                  class="button small talaria-ps-danger"
                                  disabled=${busy}
                                  onClick=${() => save(true)}
                              >
                                  Delete
                              </button>
                              <span class="grow"></span>
                              <button type="button" class="button small" onClick=${done}>
                                  Close
                              </button>
                              <button
                                  type="button"
                                  class="button small primary"
                                  disabled=${busy || draft === file.text || draft.trim() === ""}
                                  onClick=${() => save(false)}
                              >
                                  ${busy ? "Saving…" : "Save"}
                              </button>
                          </div>`
            }
        </div>`;
    }

    function Memory({ project, api }) {
        const [text, setText] = useState(null);
        const [files, setFiles] = useState(null);
        const [open, setOpen] = useState(null);
        const [error, setError] = useState(null);
        const [ask, setAsk] = useState("");
        const [asked, setAsked] = useState("");
        const instructions = useDraft(text, (value) => api("instructions", { text: value }));

        const load = () =>
            attempt(async () => {
                setFiles((await pocket.api(`memory/${encodeURIComponent(project.id)}`)).files);
            }, setError);

        useEffect(() => {
            pocket
                .api(`projects/${encodeURIComponent(project.id)}/instructions`)
                .then((found) => setText(found.text))
                .catch((failure) => setError(failure.message));
            void load();

            return pocket.on("changed", () => void load());
        }, [project.id]);

        const send = (event) => {
            event.preventDefault();

            const words = ask.trim();

            if (words === "") {
                return;
            }

            void attempt(
                async () => {
                    setAsked("sending");
                    await api("memory-request", { text: words });
                    setAsk("");
                    setAsked("sent");
                },
                (failure) => {
                    setError(failure);
                    setAsked("");
                },
            );
        };

        const index = files?.find((each) => each.name === "MEMORY.md");
        const topics = files?.filter((each) => each.name !== "MEMORY.md") ?? [];
        const row = (each) =>
            html`<div key=${each.name}>
                <${MemoryFileRow}
                    file=${each}
                    open=${open === each.name}
                    onOpen=${() => setOpen(open === each.name ? null : each.name)}
                />
                ${
                    open === each.name &&
                    html`<${MemoryEditor}
                        project=${project}
                        name=${each.name}
                        done=${() => {
                            setOpen(null);
                            void load();
                        }}
                    />`
                }
            </div>`;

        return html`<div class="talaria-ps-memory">
            ${error && html`<div class="error-box">${error}</div>`}
            <div class="talaria-ps-field">
                <span class="settings-row-title">Project instructions</span>
                <span class="settings-row-detail">
                    Like an AGENTS.md: instructions and rules you write that the coordinator and
                    every new thread read and follow.
                </span>
                ${
                    text === null
                        ? html`<${Loader} label="Reading the instructions" />`
                        : html`<textarea
                              rows="6"
                              maxlength=${MAX_INSTRUCTIONS}
                              aria-label="Project instructions"
                              placeholder="Think step by step and show reasoning for complex problems. Use specific examples."
                              value=${instructions.draft}
                              onInput=${instructions.onInput}
                              onBlur=${instructions.onBlur}
                          ></textarea>`
                }
                <div class="talaria-ps-count">
                    <${SaveState} state=${instructions.state} />
                    <span class="muted small">
                        ${counted(instructions.draft, MAX_INSTRUCTIONS)}
                    </span>
                </div>
            </div>
            <div class="talaria-ps-field">
                <span class="settings-row-title">Auto memory</span>
                <span class="settings-row-detail">
                    Notes Claude writes itself as it works in this project.
                </span>
            </div>
            ${
                files === null
                    ? html`<${Loader} label="Reading the memory" />`
                    : html`<div class="settings-label">Read every thread</div>
                          <div class="talaria-ps-files">
                              ${
                                  index === undefined
                                      ? html`<p class="muted small">No MEMORY.md yet.</p>`
                                      : row(index)
                              }
                          </div>
                          <div class="settings-label">Memory files</div>
                          <div class="talaria-ps-files">
                              ${
                                  topics.length === 0
                                      ? html`<p class="muted small">No memory files yet.</p>`
                                      : topics.map(row)
                              }
                          </div>`
            }
            <form class="talaria-ps-ask" onSubmit=${send}>
                <input
                    value=${ask}
                    placeholder="Tell Claude what to change or remove"
                    aria-label="Tell Claude what to change or remove"
                    autocomplete="off"
                    onInput=${(event) => {
                        setAsk(event.currentTarget.value);
                        setAsked("");
                    }}
                />
                <button
                    type="submit"
                    class="icon-button"
                    aria-label="Send to the coordinator"
                    disabled=${ask.trim() === "" || asked === "sending"}
                >
                    <${Icon} path=${PATHS.up} size=${18} />
                </button>
            </form>
            ${
                asked === "sent" &&
                html`<p class="muted small" role="status">
                    Sent to the project's coordinator: it changes the memory and says what it did.
                </p>`
            }
        </div>`;
    }

    // ─── Environment ───

    function Environment({ project, api }) {
        const [error, setError] = useState(null);
        const [adding, setAdding] = useState(false);
        const repository = useDraft(project.repository, (value) =>
            api("environment", { repository: value }).then(refresh),
        );
        const folders = project.folders ?? [];

        const setFolders = (next) =>
            attempt(async () => {
                await api("environment", { folders: next });
                await refresh();
            }, setError);

        // A folder is picked with the app's folder picker, on the machine the app runs on: never typed, so never mistyped.
        const add = async () => {
            setAdding(true);

            try {
                const path = await pocket.pickFolder({
                    title: "Add a folder",
                    start: folders.at(-1) ?? "~",
                    action: "Add folder",
                });

                if (path && !folders.includes(path)) {
                    await setFolders([...folders, path]);
                }
            } finally {
                setAdding(false);
            }
        };

        return html`${error && html`<div class="error-box">${error}</div>`}
            <div class="settings-rows">
                <${Row}
                    title="Repository"
                    detail=${
                        project.checkout === undefined
                            ? "The GitHub repository this project works on, as owner/name."
                            : `Checkout: ${project.checkout}`
                    }
                >
                    <div class="talaria-ps-repo">
                        <${Icon} path=${PATHS.branch} size=${16} />
                        <input
                            aria-label="Repository"
                            placeholder="owner/name"
                            value=${repository.draft}
                            onInput=${repository.onInput}
                            onBlur=${repository.onBlur}
                            onKeyDown=${(event) => event.key === "Enter" && event.currentTarget.blur()}
                        />
                    </div>
                <//>
            </div>
            <${SaveState} state=${repository.state} />
            <div class="talaria-ps-card">
                <div class="talaria-ps-card-head">
                    <span class="muted">Folders in every thread</span>
                </div>
                <div class="talaria-ps-folder">
                    <${Icon} path=${PATHS.folder} size=${16} />
                    <span class="mono grow">${project.folder}</span>
                    <span class="talaria-ps-badge">Project</span>
                </div>
                ${folders.map(
                    (each, index) =>
                        html`<div class="talaria-ps-folder" key=${each}>
                            <${Icon} path=${PATHS.folder} size=${16} />
                            <span class="mono grow">${each}</span>
                            ${
                                project.checkout !== undefined &&
                                (each === project.checkout ||
                                    each.replace(/\/+$/, "") === project.checkout) &&
                                html`<span class="talaria-ps-badge">Checkout</span>`
                            }
                            <button
                                type="button"
                                class="icon-button"
                                aria-label=${`Remove ${each}`}
                                title="Remove"
                                onClick=${() =>
                                    void setFolders(folders.filter((_, at) => at !== index))}
                            >
                                <${Icon} name="close" size=${16} />
                            </button>
                        </div>`,
                )}
                <button
                    type="button"
                    class="talaria-ps-folder talaria-ps-add"
                    disabled=${adding}
                    onClick=${add}
                >
                    <${Icon} name="plus" size=${16} />
                    <span>Add folder</span>
                </button>
            </div>
            <div class="settings-rows">
                <${Row}
                    title="Each thread in its own git worktree"
                    detail="On: a thread in a git repository works on a branch and worktree of its own. Off: threads work in the folder itself."
                >
                    <${Switch}
                        on=${project.worktrees !== false}
                        label="Each thread in its own git worktree"
                        onChange=${() =>
                            attempt(async () => {
                                await api("environment", {
                                    worktrees: project.worktrees === false,
                                });
                                await refresh();
                            }, setError)}
                    />
                <//>
            </div>`;
    }

    // ─── Usage ───

    function Usage({ project }) {
        const [data, setData] = useState(null);
        const [error, setError] = useState(null);
        const [all, setAll] = useState(false);
        const [copied, setCopied] = useState(false);

        useEffect(() => {
            pocket
                .api(`usage/${project.coordinator}`)
                .then(setData)
                .catch((failure) => setError(failure.message));
        }, [project.coordinator]);

        if (error) {
            return html`<div class="error-box">${error}</div>`;
        }

        if (data === null) {
            return html`<${Loader} label="Counting the usage" />`;
        }

        const { activity, tokens, threads } = data;
        const parts = [
            ["input", "Input", tokens.input],
            ["output", "Output", tokens.output],
            ["write", "Cache write", tokens.cacheWrite],
            ["read", "Cache read", tokens.cacheRead],
        ];
        const shown = all ? threads : threads.slice(0, SHOWN_THREADS);
        const made = (each) =>
            [
                each.prs > 0 && `${each.prs} pull request${each.prs === 1 ? "" : "s"}`,
                each.artifacts > 0 &&
                    `${each.artifacts} artifact${each.artifacts === 1 ? "" : "s"}`,
            ]
                .filter(Boolean)
                .join(" · ");

        const copy = async () => {
            const lines = [
                `${project.name}: usage`,
                `Threads done ${activity.threadsDone} · Pull requests ${activity.pullRequests} · Code changes +${activity.added} −${activity.removed} · Artifacts ${activity.artifacts}`,
                `Tokens ${compact(tokens.total)}: ${parts.map(([, label, value]) => `${label} ${compact(value)}`).join(", ")}`,
                ...threads.map(
                    (each) =>
                        `- ${each.title}: ${compact(each.tokens)} (${percent(each.share)})${made(each) ? `, ${made(each)}` : ""}`,
                ),
            ];

            try {
                await navigator.clipboard.writeText(lines.join("\n"));
                setCopied(true);
            } catch {
                setError("The browser did not let this copy.");
            }
        };

        return html`<div class="talaria-ps-usage">
            <div class="talaria-ps-usage-head">
                <span class="settings-row-title">Activity</span>
                <button
                    type="button"
                    class="icon-button"
                    aria-label="Copy the usage"
                    title=${copied ? "Copied" : "Copy the usage"}
                    onClick=${copy}
                >
                    <${Icon} path=${PATHS.copy} size=${16} />
                </button>
            </div>
            <div class="talaria-ps-stats">
                <div>
                    <b>${compact(activity.threadsDone)}</b>
                    <span>Threads done</span>
                </div>
                <div>
                    <b>${compact(activity.pullRequests)}</b>
                    <span>Pull requests</span>
                </div>
                <div>
                    <b>
                        <span class="talaria-ps-plus">+${compact(activity.added)}</span>
                        <span class="talaria-ps-minus">−${compact(activity.removed)}</span>
                    </b>
                    <span>Code changes</span>
                </div>
                <div>
                    <b>${compact(activity.artifacts)}</b>
                    <span>Artifacts</span>
                </div>
            </div>
            <div class="talaria-ps-usage-head">
                <span class="settings-row-title">Tokens</span>
                <span>${compact(tokens.total)}</span>
            </div>
            <div class="talaria-ps-bar" role="img" aria-label="Tokens by kind">
                ${parts.map(
                    ([key, label, value]) =>
                        value > 0 &&
                        html`<span
                            key=${key}
                            class=${`talaria-ps-${key}`}
                            style=${{ flexGrow: value }}
                            title=${`${label} ${compact(value)}`}
                        ></span>`,
                )}
            </div>
            <div class="talaria-ps-legend">
                ${parts.map(
                    ([key, label, value]) =>
                        html`<span key=${key}>
                            <i class=${`talaria-ps-${key}`}></i>
                            <span class="muted">${label}</span>
                            ${compact(value)}
                        </span>`,
                )}
            </div>
            ${
                threads.length > 0 &&
                html`<table class="talaria-ps-table">
                    <thead>
                        <tr>
                            <th>Threads</th>
                            <th>Made</th>
                            <th class="num">Tokens</th>
                            <th class="num">Share</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${shown.map(
                            (each) =>
                                html`<tr key=${each.id}>
                                    <td>
                                        <button
                                            type="button"
                                            class="link"
                                            onClick=${() => pocket.openConversation(each.id)}
                                        >
                                            ${each.title}
                                        </button>
                                        ${each.busy && html`<span class="talaria-ps-busy" title="Working"></span>`}
                                    </td>
                                    <td class="muted">${made(each)}</td>
                                    <td class="num">${compact(each.tokens)}</td>
                                    <td class="num">${percent(each.share)}</td>
                                </tr>`,
                        )}
                    </tbody>
                </table>`
            }
            ${
                !all &&
                threads.length > SHOWN_THREADS &&
                html`<button
                    type="button"
                    class="link talaria-ps-more"
                    onClick=${() => setAll(true)}
                >
                    Show ${threads.length - SHOWN_THREADS} more
                </button>`
            }
            <p class="muted small">
                Tokens count each thread with its helpers and subagents; the total adds the
                coordinator's own. Pull requests are the ones threads watched.
            </p>
            <p class="muted small">Totals don’t include turns still in progress.</p>
        </div>`;
    }

    // ─── Advanced ───

    function Advanced({ project, api }) {
        const [error, setError] = useState(null);
        const [link, setLink] = useState("");
        const [days, setDays] = useState("7");
        const [busy, setBusy] = useState(false);
        const paused = project.paused !== undefined;

        const grant = (event) => {
            event.preventDefault();

            void attempt(async () => {
                setBusy(true);

                try {
                    await api("debug", { grant: link.trim(), days: Number(days) });
                    setLink("");
                    await refresh();
                } finally {
                    setBusy(false);
                }
            }, setError);
        };

        return html`${error && html`<div class="error-box">${error}</div>`}
            <div class="settings-rows">
                <${Row}
                    title=${paused ? "Resume project" : "Pause project"}
                    detail=${
                        paused
                            ? `Paused ${ago(project.paused)}: Claude does no work here until you resume.`
                            : "Take a break or save usage. Claude stops working here until you resume."
                    }
                >
                    <button
                        type="button"
                        class="button small"
                        disabled=${busy}
                        onClick=${() =>
                            attempt(async () => {
                                await api("state", { paused: !paused });
                                await refresh();
                            }, setError)}
                    >
                        <${Icon} path=${paused ? PATHS.play : PATHS.moon} size=${16} />
                        ${paused ? "Resume" : "Pause"}
                    </button>
                <//>
            </div>
            <div class="talaria-ps-debug">
                <div class="talaria-ps-debug-title">
                    <${Icon} path=${PATHS.key} size=${18} />
                    <span>Debug access</span>
                </div>
                <label class="settings-row-title" for="talaria-ps-debug">
                    Give another project debug access
                </label>
                <form class="talaria-ps-grant" onSubmit=${grant}>
                    <input
                        id="talaria-ps-debug"
                        class="grow"
                        placeholder="Paste a project link"
                        autocomplete="off"
                        value=${link}
                        onInput=${(event) => setLink(event.currentTarget.value)}
                    />
                    <span class="muted">for</span>
                    <select
                        aria-label="For how long"
                        value=${days}
                        onChange=${(event) => setDays(event.currentTarget.value)}
                    >
                        <option value="1">1 day</option>
                        <option value="7">7 days</option>
                        <option value="30">30 days</option>
                    </select>
                    <button
                        type="submit"
                        class="button small"
                        disabled=${busy || link.trim() === ""}
                    >
                        Add
                    </button>
                </form>
                <p class="settings-row-detail">
                    Claude in that project can read this project’s chat and threads, but not change
                    them.
                </p>
                ${
                    (project.debugAccess ?? []).length > 0 &&
                    html`<div class="settings-rows">
                        ${project.debugAccess.map(
                            (each) =>
                                html`<${Row}
                                    key=${each.project}
                                    title=${each.name}
                                    detail=${`Can read until ${new Date(each.until).toLocaleString()}`}
                                >
                                    <button
                                        type="button"
                                        class="button small"
                                        onClick=${() =>
                                            attempt(async () => {
                                                await api("debug", { revoke: each.project });
                                                await refresh();
                                            }, setError)}
                                    >
                                        Remove
                                    </button>
                                <//>`,
                        )}
                    </div>`
                }
            </div>`;
    }

    /** The open section, kept while the sheet is open again in this tab. */
    let lastSection = "general";

    return function ProjectSettings({ close }) {
        const { data, failure } = useProjects();
        const shown = useShown();
        const [section, setSection] = useState(lastSection);
        const pane = useRef(null);
        const project = projectOf(data, shown);

        lastSection = section;

        useEffect(() => {
            if (pane.current) {
                pane.current.scrollTop = 0;
            }
        }, [section]);

        if (data === null) {
            return failure
                ? html`<div class="error-box">${failure}</div>`
                : html`<${Loader} label="Reading the project" />`;
        }

        if (project === undefined) {
            return html`<p class="muted">Open a project's coordinator to change its settings.</p>`;
        }

        const api = (path, body) =>
            pocket.api(`projects/${encodeURIComponent(project.id)}/${path}`, body);
        const props = { project, api, close };
        const body = {
            general: () => html`<${General} ...${props} />`,
            memory: () => html`<${Memory} ...${props} />`,
            environment: () => html`<${Environment} ...${props} />`,
            usage: () => html`<${Usage} ...${props} />`,
            advanced: () => html`<${Advanced} ...${props} />`,
        }[section];

        return html`<div class="settings-layout talaria-psettings">
            <nav class="settings-nav" aria-label="Project settings sections">
                <div class="settings-nav-list">
                    ${SECTIONS.map(
                        ([id, label]) =>
                            html`<button
                                key=${id}
                                type="button"
                                class=${`settings-nav-item ${id === section ? "on" : ""}`}
                                aria-current=${id === section ? "page" : undefined}
                                onClick=${() => setSection(id)}
                            >
                                <${Icon} path=${PATHS[id]} size=${18} />
                                <span>${label}</span>
                            </button>`,
                    )}
                </div>
            </nav>
            <section
                class="settings-pane"
                ref=${pane}
                aria-label=${SECTIONS.find(([id]) => id === section)[1]}
            >
                <h3 class="settings-title">${SECTIONS.find(([id]) => id === section)[1]}</h3>
                ${
                    project.paused !== undefined &&
                    section !== "advanced" &&
                    html`<p class="talaria-ps-paused">
                        This project is paused: Claude does no work here until you resume it in
                        Advanced.
                    </p>`
                }
                <div class="settings-content" key=${`${project.id}:${section}`}>${body()}</div>
            </section>
        </div>`;
    };
}
