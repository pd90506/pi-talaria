// Pi Pocket web app. No build step: edit a file under web/ and every open browser reloads.
import { render } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { folderColor } from "./colors.js";
import { framed, hearFrames } from "./frame.js";
import { canGoBack, goBack, replaceAddress, startHistory, useBack } from "./back.js";
import { BrowserPanel } from "./browser-panel.js";
import { browserAvailable, setBrowserOpen, toggleBrowser } from "./browser.js";
import { Composer, openingByAlt, shortModel, StatusLine } from "./composer.js";
import { useChanges } from "./diff.js";
import { FilesPanel, filesAvailable, setFilesOpen, toggleFiles } from "./files-panel.js";
import { dockOwner, ExtensionPage, ExtensionPanel, extPanelShown } from "./extension-ui.js";
import { LinkedButton } from "./linked-sessions.js";
import { startEdgeBack, startSwipes, useDragToClose } from "./gestures.js";
import { DockEdge } from "./dock-edge.js";
import { Splash } from "./home.js";
import { Launcher } from "./launcher.js";
import "./embedder.js";
import "./window-controls.js";
// The app fits above a phone's keyboard.
import "./keyboard.js";
import { registerWorker, updateBadge } from "./notify.js";
import {
    closePip,
    openPip,
    PipBoardBox,
    PipHost,
    pipAvailable,
    pipBoard,
    togglePip,
} from "./pip.js";
import { Drawer, ResizeHandle, Sidebar, toSessions } from "./sessions.js";
// Loaded for what it does: it gives replies' Markdown the component for pages, images, and diffs in code blocks.
import "./rich.js";
import { takeShare } from "./share.js";
import { QuoteReplyButton } from "./quote-reply.js";
import { Sheets } from "./sheets.js";
import { FolderPickLayer } from "./sheets/folder.js";
import { defineItem, slotItems } from "./slots.js";
import { branchAvailable, headLabel } from "./sheets/branch.js";
import { DockButton, isDockTab } from "./side-dock.js";
import { SignIn } from "./signin.js";
import { openSubagents } from "./subagents.js";
import { RunningBoard } from "./running-board.js";
import { SubagentsBoard } from "./subagents-board.js";
import {
    actions,
    attempt,
    canSteer,
    dismiss,
    filesShown,
    holdNotice,
    navigate,
    notify,
    openId,
    openSheet,
    panelsBeside,
    scoped,
    start,
    store,
    workspaceOrder,
} from "./store.js";
import { prefs, setPrefs, startTheme } from "./theme.js";
import { Transcript } from "./transcript.js";
import {
    APPLE,
    Boot,
    BOTTOM_SHEETS,
    html,
    Icon,
    iconPath,
    modelLabel,
    shortPath,
    useEdge,
    usePresence,
    WIDE,
} from "./ui.js";
import { toggleDictation } from "./voice.js";

/** What changed in the session's folder: lines added and removed, and how many files. It opens Changes. */
function ChangesButton() {
    const { changes } = useChanges();
    // Outside a repository Pi's edits are all there is to review (in one, they are what was committed since).
    const files = [...(changes?.files ?? []), ...(changes?.repo ? [] : (changes?.piOnly ?? []))];

    if (files.length === 0) {
        return null;
    }

    // Git counts the lines of changed files, not of new or binary ones: each side shows when it has some.
    const added = files.reduce((sum, file) => sum + (file.added ?? 0), 0);
    const removed = files.reduce((sum, file) => sum + (file.removed ?? 0), 0);
    const lines = added > 0 || removed > 0;
    const count = files.length + (changes.more ?? 0);
    const counted = `${count} ${count === 1 ? "file" : "files"}`;

    return html`<button
        class="changes-button"
        title="Uncommitted changes in this session's folder"
        aria-label=${`Changes: ${counted}${lines ? `, ${added} lines added and ${removed} removed` : ""}`}
        onClick=${() => setFilesOpen(true, "changes")}
    >
        ${added > 0 && html`<span class="added">+${added}</span>`}
        ${removed > 0 && html`<span class="removed">−${removed}</span>`}
        <span class=${lines ? "changes-files" : ""}>${counted}</span>
    </button>`;
}

// The top bar's buttons after the title: the app's own items of the `topbar` slot (slots.js), with extensions' between
// them. The menu stays last.
defineItem("topbar", {
    id: "core:subagents",
    label: "Subagents working",
    order: 100,
    render() {
        const busy = (store.state.view.subagents ?? []).filter((agent) => agent.busy).length;

        return (
            busy > 0 &&
            html`<button
                class="icon-button"
                aria-label=${`Subagents: ${busy} working`}
                title="Subagents working"
                onClick=${openSubagents}
            >
                <span class="pulse"></span>
                <span class="count">${busy}</span>
            </button>`
        );
    },
});
defineItem("topbar", {
    id: "core:changes",
    label: "Changes",
    order: 200,
    render: () => filesAvailable() && html`<${ChangesButton} key=${store.state.conversationId} />`,
});
// One button for the side dock (Threads, Files, Changes, Browser): its tabs switch between them.
defineItem("topbar", {
    id: "core:dock",
    label: "Side panel",
    order: 400,
    render: () => html`<${DockButton} />`,
});
// The sessions this one started (a project's threads, a team): one button, which lists them with where each stands. Their
// cards are in the transcript, where Pi started or messaged them.
defineItem("topbar", {
    id: "core:linked",
    label: "Linked sessions",
    order: 300,
    render: () => html`<${LinkedButton} />`,
});
defineItem("topbar", {
    id: "core:artifacts",
    label: "Artifacts",
    order: 600,
    render() {
        const artifacts = store.state.view.artifacts?.length ?? 0;

        return html`<button
            class=${`icon-button badge-host ${artifacts > 0 ? "quiet-phone" : "quiet"}`}
            aria-label="Artifacts"
            title="Artifacts"
            onClick=${() => openSheet({ type: "artifacts" })}
        >
            <${Icon} name="artifact" />
            ${artifacts > 0 && html`<span class="badge">${artifacts}</span>`}
        </button>`;
    },
});
defineItem("topbar", {
    id: "core:menu",
    label: "Menu",
    order: 1000,
    fixed: true,
    render: () =>
        html`<button
            class="icon-button"
            aria-label="Menu"
            title="Menu"
            aria-haspopup="dialog"
            aria-expanded=${store.state.sheet?.type === "menu"}
            onClick=${() => openSheet({ type: "menu" })}
        >
            <${Icon} name="more" />
        </button>`,
});

// PiP opened as a board (Appearance → PiP → Board): its × closes it, back to what was in the session's place.
defineItem("topbar", {
    id: "core:pip-close",
    label: "Close PiP",
    order: 1100,
    fixed: true,
    render: () =>
        pipBoard() &&
        html`<button
            class="icon-button"
            aria-label="Close PiP"
            title="Close PiP"
            onClick=${closePip}
        >
            <${Icon} name="close" />
        </button>`,
});

function Topbar() {
    const { view, server } = store.state;
    const conversation = view.conversation;
    const cwd = view.agent?.cwd ?? conversation?.cwd;
    const folder = String(cwd ?? "")
        .replace(/\/+$/, "")
        .split("/")
        .pop();
    const branch = headLabel(view.branch) || conversation?.worktree?.branch;
    const { sessions, conversationId } = store.state;
    // The top bar draws with each update of the conversation, as an answer streams: the session list is looked
    // through again only when it changes.
    const { listed, waiting, lead } = useMemo(
        () => ({
            listed: sessions.find((session) => session.id === conversationId)?.title,
            // The session that started this one (a project's coordinator, for a thread): one tap back to it.
            lead: (() => {
                const from = sessions.find((session) => session.id === conversationId)?.linkedFrom;
                const parent = sessions.find((session) => session.id === from?.id);

                return parent === undefined ? null : { id: parent.id, title: parent.title };
            })(),
            // Other sessions waiting for an approval, counted on the way back to them.
            waiting: sessions.filter(
                (session) => session.waiting && !session.archived && session.id !== conversationId,
            ).length,
        }),
        [sessions, conversationId],
    );
    const title = conversation?.title ?? listed ?? (store.state.missing ? "Not found" : "Loading…");
    // How far down it reaches: PiP's window on a short wide screen stops below its buttons.
    const edge = useEdge("--topbar-h", (rect) => rect.bottom);
    // Back to the session this one was opened from, as the browser's back goes (a thread, then its coordinator), or
    // to the list: never past the session before.
    const pocket = history.state?.pocket;
    const before = !pocket?.layers && (pocket?.back ?? 0) > 1;

    return html`<header class="topbar" data-part="topbar" ref=${edge}>
        <button
            class="icon-button badge-host topbar-back"
            aria-label=${`${before ? "Back" : "Back to sessions"}${waiting > 0 ? `, ${waiting} waiting for you` : ""}`}
            title=${before ? "Back" : "Sessions"}
            onClick=${before ? goBack : toSessions}
        >
            <${Icon} name="back" size=${22} />
            ${waiting > 0 && html`<span class="badge warn">${waiting}</span>`}
        </button>
        <div class="title">
            <span class="title-main" data-part="topbar-title" title=${cwd ? shortPath(cwd, server?.home) : ""}>${title}</span>
            <span class="title-sub" data-part="topbar-sub">
                ${
                    folder &&
                    html`<span
                        class="folder-mark"
                        style=${`--folder:${folderColor(cwd)}`}
                        aria-hidden="true"
                    ></span>`
                }
                ${
                    conversation?.kind === "subagent"
                        ? html`<span class="title-folder title-parent">
                              subagent of ${conversation.parent?.title ?? "?"}
                          </span>
                          <button
                              class="title-model"
                              aria-label=${`Model: ${modelLabel(view.agent)}: change it`}
                              title=${`Model: ${modelLabel(view.agent)}`}
                              onClick=${() => openSheet({ type: "model" })}
                          >
                              <span class="title-model-name">${shortModel(view.agent)}</span>
                          </button>`
                        : html`${
                              lead &&
                              html`<button
                                  class="title-lead"
                                  aria-label=${`Started from ${lead.title ?? "another session"}: open it`}
                                  title=${`Started from ${lead.title ?? "another session"}`}
                                  onClick=${() => navigate(lead.id)}
                              >
                                  <${Icon} name="back" size=${11} /><span class="title-lead-name"
                                      >${lead.title ?? "Started from"}</span
                                  >
                              </button>`
                          }
                          ${
                              folder &&
                              html`<span class="title-folder" aria-hidden="true">${folder}</span>`
                          }
                          ${
                              branch &&
                              (branchAvailable()
                                  ? html`<button
                                        class="title-branch"
                                        aria-label=${view.branch?.detached ? `No branch, at ${branch}: switch to one` : `Branch ${branch}: switch or make a branch`}
                                        title=${view.branch?.detached ? "No branch: switch to one" : "Switch or make a branch"}
                                        onClick=${() => openSheet({ type: "branch" })}
                                    >
                                        <${Icon} name="fork" size=${10} /><span class="title-branch-name">${branch}</span>
                                    </button>`
                                  : html`<span class="title-branch" title="The git branch">
                                        <${Icon} name="fork" size=${10} /><span class="title-branch-name">${branch}</span>
                                    </span>`)
                          }
                          ${
                              conversation?.worktree &&
                              html`<span class="title-worktree" aria-hidden="true">worktree</span>`
                          }`
                }
            </span>
        </div>
        ${slotItems("topbar").map(({ node }) => node)}
    </header>`;
}

/**
 * A notice, as a small tile: a state square in its level's color, the message, and a countdown line until it goes. A
 * tap dismisses it, or does what it offers (a chevron says so); on a phone, a swipe up puts it away.
 */
function Notice({ notice, leaving }) {
    const ref = useRef(null);
    const [pointed, setPointed] = useState(false);
    const [focused, setFocused] = useState(false);
    const held = (pointed || focused) && !leaving;

    // Its countdown, and the line that shows it, wait while it is being read or reached for.
    useEffect(() => holdNotice(notice.id, held), [held]);

    useDragToClose(ref, {
        dir: "up",
        onClose: () => dismiss(notice.id),
        enabled: BOTTOM_SHEETS.matches,
        // It fades as it goes, not the stack behind it.
        scrim: ref,
    });

    return html`<button
        ref=${ref}
        class=${`notice ${notice.level} ${notice.action ? "acts" : ""} ${held ? "held" : ""} ${leaving ? "leaving" : ""}`}
        data-part="notice"
        style=${`--life:${notice.life ?? 4500}ms`}
        onPointerEnter=${() => setPointed(true)}
        onPointerLeave=${() => setPointed(false)}
        onFocus=${() => setFocused(true)}
        onBlur=${() => setFocused(false)}
        onClick=${() => {
            dismiss(notice.id);
            notice.action?.();
        }}
    >
        <span class="notice-mark" aria-hidden="true"></span>
        <span class="notice-text">${notice.message}</span>
        <${Icon} name=${notice.action ? "chevron" : "close"} size=${14} />
    </button>`;
}

/** Notices: each slides in, counts down, and slides out when it goes. */
function Notices() {
    const { notices } = store.state;
    const [gone, setGone] = useState([]);
    const before = useRef(notices);

    useEffect(() => {
        const removed = before.current.filter(
            (notice) => !notices.some((each) => each.id === notice.id),
        );

        before.current = notices;

        if (removed.length === 0) {
            return;
        }

        setGone((list) => [...list, ...removed]);
        setTimeout(
            () => setGone((list) => list.filter((notice) => !removed.includes(notice))),
            160,
        );
    }, [notices]);
    const all = [
        ...notices,
        ...gone.filter((notice) => !notices.some((each) => each.id === notice.id)),
    ].sort((a, b) => a.id - b.id);

    if (all.length === 0) {
        return null;
    }

    return html`<div class="notices" data-part="notices" role="status" aria-live="polite">
        ${all.map(
            (notice) =>
                html`<${Notice}
                    key=${notice.id}
                    notice=${notice}
                    leaving=${!notices.includes(notice)}
                />`,
        )}
    </div>`;
}

/** The launcher, kept on screen a moment after it closes so it can fade out. */
function LauncherHost() {
    const [opening, setOpening] = useState({ n: 0, returnTo: document.activeElement });
    const wasOpen = useRef(Boolean(store.state.launcher));

    // Observe logical openings before batched renders: even a close/reopen in one task gets a fresh launcher.
    // Issue #62, reported by @arunsathiya: a retained, inert launcher must not reopen without its input focused.
    useLayoutEffect(
        () =>
            store.subscribe((state) => {
                const next = Boolean(state.launcher);

                if (next && !wasOpen.current) {
                    const target = document.activeElement;

                    setOpening((previous) => ({
                        n: previous.n + 1,
                        returnTo:
                            target === document.body || target?.closest(".launcher-overlay")
                                ? previous.returnTo
                                : target,
                    }));
                }

                wasOpen.current = next;
            }),
        [],
    );

    const [open, leaving] = usePresence(store.state.launcher ? opening : null, 150);

    useBack(Boolean(store.state.launcher), () => store.set({ launcher: false }));

    return open
        ? html`<${Launcher} key=${open.n} leaving=${leaving} returnTo=${open.returnTo} />`
        : null;
}

/**
 * The Browser panel or the Files tile. Where it covers the conversation it is a screen pushed over it, kept a moment
 * after it closes so it can slide away; beside the conversation it goes at once.
 */
function PanelHost({ shown, panel }) {
    const [kept, leaving] = usePresence(shown || null, 240);
    const covering = shown && !panelsBeside();

    // Over the conversation, keys go to the panel (a dialog then, with Tab kept in it), unless something in it already
    // took them; when it goes, they go back to what had them before, unless something else took them meanwhile.
    useLayoutEffect(() => {
        if (!covering) {
            return undefined;
        }

        const opener = document.activeElement;
        const box = document.querySelector(
            ".layout > :is(.files-tile, .browser, .ext-panel):not(.leaving)",
        );

        if (box && !box.contains(opener)) {
            box.focus({ preventScroll: true });
        }

        return () => {
            const active = document.activeElement;

            // Not into a text field on touch screens, where its keyboard would pop up.
            if (
                (active === null || active === document.body || box?.contains(active)) &&
                opener?.isConnected &&
                !box?.contains(opener) &&
                !(
                    matchMedia("(pointer: coarse)").matches &&
                    opener.matches("input, textarea, [contenteditable]")
                )
            ) {
                opener.focus({ preventScroll: true });
            }
        };
    }, [covering]);

    if (kept === null || (leaving && panelsBeside())) {
        return null;
    }

    return html`<${panel} leaving=${leaving} />`;
}

/** A dev instance (`--sandbox`): a band that says so, so it is not taken for the real app. */
function DevBanner({ sandbox }) {
    if (sandbox === undefined || sandbox === null) {
        return null;
    }

    return html`<div class="dev-banner" data-part="dev-banner" title="A copy of the data: nothing here reaches outside">
        DEV${sandbox ? ` · ${sandbox}` : ""}
    </div>`;
}

/** Which panel the side dock showed at the last render, and whether a tab changed since it opened (`App`). */
let lastDocked = null;
let dockSteady = false;

function App() {
    const state = store.state;

    const sandbox = state.server?.sandbox;

    useEffect(() => {
        const name = sandbox === undefined ? "Pi Pocket" : "DEV · Pi Pocket";

        document.title = state.view.conversation?.title
            ? `${state.view.conversation.title} · ${name}`
            : name;
    }, [state.view.conversation?.title, sandbox]);

    // A checked device view can draw before `/api/me`; with no copy, keep the usual boot screen.
    if (state.me === undefined && state.view.conversation == null) {
        return html`<${Boot}
            caption=${state.notices.some((notice) => notice.level === "error") ? "waiting for the server" : "starting"}
        />
        <${Notices} />`;
    }

    if (state.me === null) {
        return html`<${SignIn} /><${Notices} />`;
    }

    // In a frame (a project's thread in the side dock): the conversation and its message box, nothing around them.
    if (framed) {
        return html`<div class="layout framed" data-part="app">
            <div class="pane window" data-part="pane">
                <${Transcript} key=${state.conversationId} />
                ${
                    state.view.conversation &&
                    !state.missing &&
                    html`<${Composer} key=${state.conversationId} />`
                }
            </div>
            <${Sheets} />
            <${FolderPickLayer} />
            <${QuoteReplyButton} />
            <${Notices} />
        </div>`;
    }

    const inConversation = state.conversationId !== null;
    // The sidebar and the splash show only on wide screens (style.css): narrower, they are not drawn at all. A phone
    // drew the sidebar's session list beside its own, hidden, on each change and each Back.
    const sidebar = WIDE.matches;
    // The subagents board, or an extension's page, takes the conversation's place, and the panels beside it give it
    // their room.
    const board = state.board;
    const page = !board && state.page !== null;
    const placed = board || page;
    // Beside a dock a module owns (a project's coordinator), only its panels: no Browser, no Files.
    const owned = inConversation && dockOwner() !== null;
    const browsing =
        inConversation &&
        !placed &&
        !owned &&
        state.browserOpen &&
        browserAvailable() &&
        !state.missing;
    const filing = !placed && !owned && filesShown(state);
    // An extension's panel, in the same place: one panel at a time, so opening one closes the others.
    const paneling = !placed && !browsing && !filing && extPanelShown(state);
    // A panel of the side dock beside the conversation: the gap left of it drags its width (dock-edge.js).
    const docking =
        browsing || filing || (paneling && isDockTab(state.extPanel.module, state.extPanel.id));
    const docked = !docking ? null : browsing ? "browser" : filing ? "files" : "ext";

    // A tab of the side dock changed while the dock stayed open: the same place, so the panel that comes does not pop
    // in as a new window would. Until the dock closes.
    dockSteady = docked !== null && (dockSteady || (lastDocked !== null && lastDocked !== docked));
    lastDocked = docked;

    return html`<div
        class=${`layout ${inConversation || placed ? "" : "home"} ${browsing ? "browsing" : ""} ${filing ? "filing" : ""} ${paneling ? "paneling" : ""} ${dockSteady ? "dock-steady" : ""}`}
        data-part="app"
    >
        <aside class="sidebar window" data-part="sidebar">
            ${
                sidebar &&
                html`<div class="sidebar-clip">
                    <${Sidebar} />
                </div>`
            }
        </aside>
        ${sidebar && html`<div class="gutter sidebar-gutter"><${ResizeHandle} /></div>`}
        <div class=${`pane window ${placed ? "boarded" : ""}`} data-part="pane">
            ${
                board === "running"
                    ? html`<${RunningBoard} key=${state.boardFilter ?? "all"} />`
                    : board
                      ? html`<${SubagentsBoard} />`
                      : page
                        ? html`<${ExtensionPage} key=${`${state.page.module}:${state.page.id}`} />`
                        : inConversation
                          ? html`<${Topbar} />
                    <${Transcript} key=${state.conversationId} />
                    ${
                        state.view.conversation &&
                        !state.missing &&
                        // PiP's conversation as a board has PiP's own box, the one its panel has.
                        (pipBoard()
                            ? html`<${PipBoardBox}><${StatusLine} /><//>`
                            : html`<${Composer} key=${state.conversationId} />`)
                    }`
                          : html`<div class="home-list" data-part="home-list">
                          <${Sidebar} />
                      </div>
                      ${sidebar && html`<${Splash} />`}`
            }
        </div>
        ${docking && html`<div class="gutter dock-gutter"><${DockEdge} /></div>`}
        <${PanelHost}
            key=${`browser:${state.conversationId}`}
            shown=${browsing}
            panel=${BrowserPanel}
        />
        <${PanelHost} key=${`files:${state.conversationId}`} shown=${filing} panel=${FilesPanel} />
        <${PanelHost}
            key=${`ext:${state.conversationId}`}
            shown=${paneling}
            panel=${ExtensionPanel}
        />
        <${Drawer} />
        <${PipHost} />
        <${Sheets} />
        <${FolderPickLayer} />
        <${QuoteReplyButton} />
        <${LauncherHost} />
        <${DevBanner} sandbox=${sandbox} />
        <${Notices} />
    </div>`;
}

// ─── Windows and keys ───────────────────────────────────────────────────────────

/** Which window has focus, as Hyprland shows it: the one under the mouse (Omarchy's follow_mouse), or that took a tap or a key. */
function focusWindow(event) {
    if (event.type === "pointerover" && event.pointerType !== "mouse") {
        return;
    }

    const win = event.target.closest?.(".window");

    if (!win) {
        return;
    }

    // By the window's part name, as themes know it: `sidebar`, `browser-panel`, `files-panel`,
    // `extension-panel`.
    const name =
        ["sidebar", "browser-panel", "files-panel", "extension-panel"].find((each) =>
            win.matches(`[data-part~="${each}"]`),
        ) ?? "pane";

    if (document.documentElement.dataset.focus !== name) {
        document.documentElement.dataset.focus = name;
    }
}

// The conversation's window has the focus until another takes it: `data-focus` always names one, for themes too.
document.documentElement.dataset.focus ??= "pane";
document.addEventListener("pointerover", focusWindow, true);
document.addEventListener("pointerdown", focusWindow, true);
document.addEventListener("focusin", focusWindow, true);

const typingIn = (target) =>
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
const wide = () => WIDE.matches;

/** Go to the session `by` places away in workspace order, wrapping around. */
function step(by) {
    const order = workspaceOrder();

    if (order.length === 0) {
        return;
    }

    const at = order.findIndex((session) => session.id === openId());

    const next = order[(at + by + order.length) % order.length].id;

    openingByAlt(next);
    navigate(next);
}

addEventListener("keydown", (event) => {
    if (event.isComposing) {
        return;
    }

    if (event.key === "Alt") {
        document.documentElement.dataset.alt = "on";
    }

    // Cmd on Apple keyboards, where Ctrl+K and Ctrl+B edit text; Ctrl elsewhere.
    const mod = APPLE ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    const key = event.key.toLowerCase();

    if (event.defaultPrevented || !store.state.me) {
        return;
    }

    if (mod && !event.altKey && !event.shiftKey && key === "k") {
        event.preventDefault();
        store.set({ launcher: !store.state.launcher, drawer: false });

        return;
    }

    // Find in this session: the browser's own find misses the messages the transcript does not draw.
    if (
        mod &&
        !event.altKey &&
        !event.shiftKey &&
        key === "f" &&
        store.state.view.conversation &&
        !store.state.launcher &&
        !store.state.board &&
        !store.state.page
    ) {
        event.preventDefault();
        openSheet({ type: "find" });

        return;
    }

    // Narrower screens: the sidebar as a drawer, in and out.
    if (mod && !event.altKey && !event.shiftKey && key === "b" && !wide()) {
        event.preventDefault();
        store.set({ drawer: !store.state.drawer });

        return;
    }

    // Option types characters on Apple keyboards, and AltGr does on many layouts: no Alt shortcuts there while typing.
    const altTypes = event.getModifierState?.("AltGraph") || (APPLE && typingIn(event.target));

    if (event.altKey && !event.ctrlKey && !event.metaKey && !altTypes) {
        const digit = /^Digit([1-9])$/.exec(event.code);

        if (digit) {
            const session = workspaceOrder()[Number(digit[1]) - 1];

            event.preventDefault();

            if (session) {
                openingByAlt(session.id);
                navigate(session.id);
            }

            return;
        }

        if (event.code === "ArrowDown" || event.code === "ArrowUp") {
            event.preventDefault();
            step(event.code === "ArrowDown" ? 1 : -1);

            return;
        }

        if (event.code === "KeyN" && canSteer() && !scoped()) {
            event.preventDefault();
            openSheet({ type: "cwd", mode: "new" });

            return;
        }

        if (event.code === "KeyT") {
            event.preventDefault();
            setPrefs({ showThinking: !prefs().showThinking });
            notify("info", `Show thinking: ${prefs().showThinking ? "on" : "off"}.`);

            return;
        }

        // The panels are not beside the subagents board, nor an extension's page.
        if (
            event.code === "KeyB" &&
            store.state.conversationId !== null &&
            !store.state.board &&
            !store.state.page &&
            browserAvailable()
        ) {
            event.preventDefault();
            toggleBrowser();

            return;
        }

        if (event.code === "KeyE" && !store.state.board && !store.state.page && filesAvailable()) {
            event.preventDefault();
            toggleFiles();

            return;
        }

        // PiP, the assistant over every screen; not under a sheet, where it would open unseen.
        if (event.code === "KeyA" && pipAvailable() && !store.state.sheet) {
            event.preventDefault();
            togglePip();

            return;
        }

        // Dictation into the message box in view: PiP's while it is open, else the session's.
        if (
            event.code === "KeyV" &&
            !store.state.sheet &&
            !store.state.launcher &&
            toggleDictation()
        ) {
            event.preventDefault();

            return;
        }
    }

    // Esc closes PiP first, unless a sheet or the launcher is over it: those close first.
    if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        store.state.pipOpen &&
        !store.state.sheet &&
        !store.state.launcher
    ) {
        event.preventDefault();
        closePip();

        return;
    }

    // Esc closes the Files tile or the Browser panel where it covers the conversation, as back does. What is inside
    // takes it first: a file open over the tree, the page in the panel, a field.
    const cover =
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !store.state.sheet &&
        !store.state.launcher &&
        !store.state.drawer &&
        document.querySelector(
            '.layout > [aria-modal="true"]:is(.files-tile, .browser):not(.leaving)',
        );

    if (cover) {
        event.preventDefault();

        if (cover.classList.contains("files-tile")) {
            setFilesOpen(false);
        } else {
            setBrowserOpen(false);
        }

        return;
    }

    if (event.key === "Escape" && !event.defaultPrevented) {
        stopOnSecondEscape();
    }

    if (
        event.key === "?" &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !typingIn(event.target) &&
        !store.state.sheet &&
        !store.state.launcher
    ) {
        event.preventDefault();
        openSheet({ type: "shortcuts" });
    }
});
/** When Esc was last pressed while Pi worked: a second press soon after stops it. */
let escapedAt = 0;
/** The notice the first press shows. */
let escapeNotice = null;
const ESCAPE_TWICE_MS = 1500;

/** Esc twice stops Pi, as Esc does in other agents' terminals. Twice, since Esc also closes things and leaves fields. */
function stopOnSecondEscape() {
    const { view, sheet, launcher, board, page, drawer } = store.state;

    // Esc closes these first.
    if (sheet || launcher || board || page || drawer || !view.live?.busy || !canSteer()) {
        return;
    }

    if (Date.now() - escapedAt < ESCAPE_TWICE_MS) {
        escapedAt = 0;
        // Pressed again: what it asked for is done.
        dismiss(escapeNotice);
        attempt(actions.abort);

        return;
    }

    escapedAt = Date.now();
    const notice = (escapeNotice = notify("info", "Press Esc again to stop Pi."));

    // Up only while a second press stops Pi.
    setTimeout(() => dismiss(notice), ESCAPE_TWICE_MS);
}

const altUp = () => delete document.documentElement.dataset.alt;

addEventListener("keyup", (event) => event.key === "Alt" && altUp());
addEventListener("blur", altUp);

// The whole tree re-renders from the store; Preact's diff keeps that cheap. Batched per microtask.
startTheme();
// Where the session list is not beside the conversation, a conversation opened straight away gets it under it, so back
// goes to the list rather than out of the app.
startHistory({ home: !wide() });
startEdgeBack();
// One hand on a phone: on the conversation, swipe right to go back and left for the Files tile.
startSwipes((where) => {
    const { conversationId, view, missing } = store.state;

    // The subagents board or an extension's page in the conversation's place (or the home screen's): right goes back,
    // as its × does.
    if (where === "board") {
        return { right: { path: iconPath("back"), label: "Back", run: goBack } };
    }

    if (conversationId === null || !view.conversation || missing) {
        return {};
    }

    if (where === "files") {
        return { right: { path: iconPath("back"), label: "Back", run: goBack } };
    }

    // Back to the list, or to the session before when that is where back goes.
    const toList = !canGoBack() || history.state?.pocket?.back === 1;

    return {
        right: {
            path: iconPath("back"),
            label: toList ? "Sessions" : "Back",
            run: () => (canGoBack() ? goBack() : toSessions()),
        },
        left: filesAvailable()
            ? { path: iconPath("folder"), label: "Files", run: () => setFilesOpen(true) }
            : null,
    };
});
const root = document.getElementById("app");
let queued = false;

store.subscribe(() => {
    if (queued) {
        return;
    }

    queued = true;
    queueMicrotask(() => {
        queued = false;
        render(html`<${App} />`, root);
    });
});
render(html`<${App} />`, root);

// PiP's notifications open its panel, over whatever was open: `/?pip=1`. Opened once the server says PiP is here.
if (new URLSearchParams(location.search).has("pip")) {
    replaceAddress(location.pathname);
    const stop = store.subscribe(() => {
        if (store.state.server) {
            stop();
            openPip();
        }
    });
}

// The worker shows notifications and receives what other apps share; it needs a secure page (https or localhost). A
// frame leaves both to the page around it, which also opens the sessions a frame asks for.
if (!framed) {
    registerWorker();
    store.subscribe(updateBadge);
    hearFrames((id) => navigate(id));
}

start();
// Something shared from another app: the service worker kept it, and redirected here to choose where it goes.
const shared = new URLSearchParams(location.search).get("share");

if (shared !== null) {
    replaceAddress(location.pathname);
    takeShare(shared).then(
        (share) =>
            share
                ? store.set({ sheet: { type: "share", share } })
                : notify("error", "What was shared did not arrive. Share it again."),
        () => notify("error", "What was shared could not be read. Share it again."),
    );
}
