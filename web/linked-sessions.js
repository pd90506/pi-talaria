// Linked sessions where the conversation meets them: a card in the transcript where Pi started or messaged one
// (`LinkedCall`), the status on a linked session's message (`SessionStatus`), and, in the top bar, one button that lists
// the sessions this one started (`LinkedButton`, `LinkedSheet`). Only the server's list for this person may name one.
import { openSession, sessionStatus } from "./extension-ui.js";

export { openSession };
import { closeSheet, openSheet, store } from "./store.js";
import { html, Icon, Sheet } from "./ui.js";

/** The sessions this one started that this person may see, newest first. */
export function startedHere(sessions, conversationId) {
    return sessions
        .filter((session) => session.linkedFrom?.id === conversationId)
        .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

/** The session at an address of this conversation, when this person may open it. */
export function peerSession(address) {
    const id = address === undefined ? undefined : store.state.view.linkedPeers?.[address];

    return id === undefined ? undefined : store.state.sessions.find((each) => each.id === id);
}

/** Where a session stands, as a small pill: its words in the color of its tone. */
export function SessionStatus({ session }) {
    const status = sessionStatus(session);

    return html`<span
        class="session-status"
        data-part="session-status"
        data-tone=${status.tone}
        title=${status.title}
        >${status.label}</span
    >`;
}

/**
 * A call that started or messaged a linked session, in its place in the transcript: a card with what the call did, the
 * session's name and where it stands, and Open. `children` is the call's own line, for its arguments and result.
 */
export function LinkedCall({ said, time, children }) {
    const session = peerSession(said.address);
    const name = session ? (session.title ?? "New session") : undefined;

    // The head opens the session as Open does: its button is the one for the keyboard and screen readers.
    return html`<div class="linked-call" data-part="linked-call">
        <div
            class=${`linked-head ${session ? "tappable" : ""}`}
            data-part="linked-head"
            onClick=${session && (() => openSession(session))}
        >
            <span class="linked-mark" data-part="linked-mark" aria-hidden="true">
                <${Icon} name="fork" size=${16} />
            </span>
            <span class="linked-who">
                <span class="linked-kicker">
                    <span class="linked-tag">${said.kicker}</span>
                    ${time && html`<span>· ${time}</span>`}
                </span>
                <span class="linked-title">
                    <span
                        class=${`linked-name ${name ? "" : "unknown"}`}
                        data-part="linked-name"
                    >
                        ${name ?? (said.address ? "A session you cannot open" : "Starting…")}
                    </span>
                    ${session && html`<${SessionStatus} session=${session} />`}
                </span>
            </span>
            ${
                session &&
                html`<button
                    class="linked-open"
                    data-part="linked-open"
                    aria-label=${`Open ${name}`}
                    onClick=${(event) => {
                        event.stopPropagation();
                        openSession(session);
                    }}
                >
                    Open
                    <${Icon} path="M5 12h14M13 6l6 6-6 6" size=${14} />
                </button>`
            }
        </div>
        ${children}
    </div>`;
}

/** The top bar's button for the sessions this one started: their count, and a sheet that lists them. */
export function LinkedButton() {
    const { conversationId, sessions, sessionsLoaded } = store.state;

    if (!sessionsLoaded || conversationId === null) {
        return null;
    }

    const started = startedHere(sessions, conversationId);

    if (started.length === 0) {
        return null;
    }

    const open = started.filter((session) => !session.archived).length;

    return html`<button
        class="icon-button badge-host linked-button"
        data-part="linked-button"
        aria-label=${`Linked sessions: ${started.length}`}
        title="Linked sessions"
        aria-haspopup="dialog"
        aria-expanded=${store.state.sheet?.type === "linked"}
        onClick=${() => openSheet({ type: "linked" })}
    >
        <${Icon} name="fork" size=${18} />
        ${open > 0 && html`<span class="badge">${open}</span>`}
    </button>`;
}

/** The sessions this one started, with where each stands: a tap opens one. */
export function LinkedSheet() {
    const { conversationId, sessions } = store.state;
    const started = startedHere(sessions, conversationId);
    const open = started.filter((session) => !session.archived);
    const done = started.filter((session) => session.archived);
    const row = (session) => html`<button
        class="list-item linked-row"
        key=${session.id}
        data-part="linked-row"
        onClick=${() => {
            closeSheet();
            openSession(session);
        }}
    >
        <span class="linked-row-name">${session.title ?? "New session"}</span>
        <${SessionStatus} session=${session} />
    </button>`;

    return html`<${Sheet} title="Linked sessions" onClose=${closeSheet}>
        ${started.length === 0 && html`<p class="muted">This session started none.</p>`}
        <div class="sheet-list">${open.map(row)}</div>
        ${
            done.length > 0 &&
            html`<p class="muted small linked-sheet-group">Done</p>
                <div class="sheet-list">${done.map(row)}</div>`
        }
    <//>`;
}
