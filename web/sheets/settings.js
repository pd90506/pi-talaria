// Settings: one page for the app, as Claude's desktop app has it. Its sections are on the left, with a search, and the
// open one's settings on the right, each a row: what it is, what it does, and its control. Sections that were sheets of
// their own (Appearance, Notifications, Providers, …) show their content here (`SheetInline` in `ui.js`). On a phone it
// is the whole screen: the sections as a list, and a section in their place with a way back, as iOS Settings has it.
import { useEffect, useRef, useState } from "preact/hooks";
import { useBack } from "../back.js";
import { hostMenu } from "../embedder.js";
import { extensionMenuItems, safeMode } from "../extension-ui.js";
import { triggersOn } from "../commands.js";
import { modelRefreshAvailable, refreshModels } from "../model-refresh.js";
import { NotificationsSheet } from "../notify.js";
import {
    api,
    attempt,
    closeSheet,
    notify,
    openRunning,
    openSheet,
    signOut,
    store,
} from "../store.js";
import { lookLabel } from "../theme.js";
import { BOTTOM_SHEETS, html, Icon, Sheet, SheetBack, SheetInline } from "../ui.js";
import { AppearanceSheet } from "./appearance.js";
import { ExtensionsSheet } from "./extensions.js";
import { HooksSheet } from "./hooks.js";
import { defaultLabel, defaultsKept } from "./model.js";
import { ProvidersSheet } from "./providers.js";
import { ShortcutsSheet } from "./shortcuts.js";
import { SpendSheet } from "./spend.js";
import { VersionsSheet } from "./versions.js";

// Key hints are for people with a keyboard: a touch screen has none.
const touch = matchMedia("(pointer: coarse)").matches;

/** The section open last: Settings opens on it again. */
let lastSection = null;

/** A setting: its name and what it does on the left, its control on the right. */
export function SettingsRow({ title, detail = "", children = null, danger = false }) {
    return html`<div class=${`settings-row ${danger ? "danger" : ""}`}>
        <div class="settings-row-text">
            <span class="settings-row-title">${title}</span>
            ${detail && html`<span class="settings-row-detail">${detail}</span>`}
        </div>
        ${children && html`<div class="settings-row-control">${children}</div>`}
    </div>`;
}

/** A row's button. */
function RowButton({ label, onClick, kind = "" }) {
    return html`<button class=${`button small ${kind}`} onClick=${onClick}>${label}</button>`;
}

/** A sheet's content as a section's, under the section's own title. */
function Inline({ children }) {
    return html`<${SheetInline.Provider} value=${true}>${children}<//>`;
}

/** The longest name, as the server allows it (`MAX_NAME` in `api.ts`). */
const MAX_NAME = 60;

/** The owner's name, in a field that saves when it is left or Enter is pressed; Escape puts the saved one back. */
function NameField({ name }) {
    const [draft, setDraft] = useState(name);
    const [saving, setSaving] = useState(false);
    const focused = useRef(false);

    // A name changed elsewhere (another tab) shows here, unless this field is being typed in.
    useEffect(() => {
        if (!focused.current) {
            setDraft(name);
        }
    }, [name]);

    const save = async () => {
        const next = draft.replace(/\s+/g, " ").trim();

        if (next === name || saving) {
            setDraft(name);

            return;
        }

        if (next === "") {
            notify("error", "A name can't be empty.");
            setDraft(name);

            return;
        }

        setSaving(true);
        const answer = await attempt(() => api("me", { name: next }, { method: "PATCH" }));

        setSaving(false);

        if (answer?.user) {
            store.set({ me: { ...store.state.me, name: answer.user.name } });
            setDraft(answer.user.name);
        } else {
            setDraft(name);
        }
    };

    return html`<input
        class="settings-name-input"
        type="text"
        aria-label="Name"
        autocomplete="name"
        spellcheck="false"
        maxlength=${MAX_NAME}
        value=${draft}
        disabled=${saving}
        onFocus=${() => {
            focused.current = true;
        }}
        onInput=${(event) => setDraft(event.currentTarget.value)}
        onKeyDown=${(event) => {
            // Enter and Escape that choose or end an input method's text (Chinese, Japanese, …) are its own.
            if (event.isComposing || event.keyCode === 229) {
                return;
            }

            if (event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.blur();
            } else if (event.key === "Escape") {
                // The sheet stays open: Escape only takes back what was typed.
                const field = event.currentTarget;

                event.stopPropagation();
                setDraft(name);
                requestAnimationFrame(() => field.blur());
            }
        }}
        onBlur=${() => {
            focused.current = false;
            void save();
        }}
    />`;
}

/** Who this is: their name, which the owner can change, and how the server knows this browser is them. */
function AccountSection() {
    const { me, recognizedBy } = store.state;
    const owner = me?.role === "owner";
    const name = me?.name ?? "You";
    const role = { owner: "Owner", guest: "Guest", viewer: "Viewer" }[me?.role] ?? me?.role ?? "";
    const tailscale = recognizedBy?.by === "tailscale";

    return html`<div class="settings-profile">
            <span class="settings-avatar" aria-hidden="true">${name.trim().charAt(0).toUpperCase()}</span>
            <div class="settings-profile-text">
                <span class="settings-profile-name">${name}</span>
                <span class="settings-profile-role">
                    ${owner ? "Owner of this server" : role}
                </span>
            </div>
        </div>
        <div class="settings-rows">
            ${
                owner
                    ? html`<${SettingsRow}
                          title="Name"
                          detail="How the app shows you, and what Pi calls you."
                      >
                          <${NameField} name=${me?.name ?? ""} />
                      <//>`
                    : html`<${SettingsRow} title="Name" detail="The owner named you when they invited you.">
                          <span class="settings-row-value">${name}</span>
                      <//>`
            }
            ${
                tailscale
                    ? html`<${SettingsRow}
                          title="Recognized by Tailscale"
                          detail=${`Your devices signed in to Tailscale as ${recognizedBy.login} open the app as you, with no sign-in.`}
                      />`
                    : html`<${SettingsRow}
                          title="Recognized by a sign-in key"
                          detail="This browser keeps a key that says it's you. Signing out removes it."
                      />`
            }
        </div>
        <div class="settings-label">Devices</div>
        <div class="settings-rows">
            <${SettingsRow}
                title="Sign in another device"
                detail=${
                    tailscale
                        ? "For a device that isn't signed in to Tailscale as you: a one-time link and code, as a QR code too."
                        : "A one-time link and code, as a QR code too, that signs another device in as you."
                }
            >
                <${RowButton} label="Show code" onClick=${() => openSheet({ type: "device" })} />
            <//>
            ${
                !tailscale &&
                html`<${SettingsRow}
                    title="Sign out"
                    detail="Sign this browser out. What it kept of your sessions goes too."
                >
                    <${RowButton} label="Sign out" kind="danger" onClick=${signOut} />
                <//>`
            }
        </div>`;
}

function ModelsSection() {
    const { server, models, modelRefresh, me } = store.state;
    const owner = me?.role === "owner";

    return html`<div class="settings-rows">
        ${
            owner &&
            defaultsKept() &&
            html`<${SettingsRow}
                title="Default model"
                detail=${`What new sessions start with: ${
                    defaultLabel(server?.defaultModel, models) ||
                    "the project's, the last picked, then Pi's global one"
                }.`}
            >
                <${RowButton}
                    label="Change"
                    onClick=${() => openSheet({ type: "model", id: "default", forDefault: true })}
                />
            <//>`
        }
        ${
            modelRefreshAvailable() &&
            html`<${SettingsRow}
                title="Refresh models"
                detail="Read models.json again and ask each provider for its models."
            >
                <${RowButton}
                    label=${modelRefresh.loading ? "Refreshing…" : "Refresh"}
                    onClick=${refreshModels}
                />
            <//>`
        }
    </div>`;
}

function UsageSection() {
    return html`<div class="settings-rows">
            <${SettingsRow} title="Running now" detail="Everything Pi is doing, in every session.">
                <${RowButton} label="Open" onClick=${openRunning} />
            <//>
        </div>
        <div class="settings-label">Spend</div>
        <${Inline}><${SpendSheet} /><//>`;
}

function ExtensionsSection() {
    const items = extensionMenuItems();

    return html`${
        items.length > 0 &&
        html`<div class="settings-rows">
                ${items.map(
                    (
                        each,
                    ) => html`<${SettingsRow} key=${each.key} title=${each.label} detail=${each.hint}>
                        <${RowButton} label="Open" onClick=${each.run} />
                    <//>`,
                )}
            </div>
            <div class="settings-label">Modules</div>`
    }
        ${safeMode() && html`<p class="muted small">This tab loads none of their browser parts (safe mode).</p>`}
        <${Inline}><${ExtensionsSheet} /><//>`;
}

function ServerSection() {
    const { me, server } = store.state;
    const owner = me?.role === "owner";
    const restart = () =>
        attempt(async () => {
            await api("restart", {});
            closeSheet();
            notify("info", "Restarting. Running work continues after the restart.");
        });

    return html`${
        owner &&
        server?.supervised &&
        html`<div class="settings-rows">
            <${SettingsRow}
                title="Restart server"
                detail="Running work resumes after the restart. A tool call cut off mid-run may come back as interrupted."
            >
                <${RowButton} label="Restart" onClick=${restart} />
            <//>
        </div>`
    }
        ${
            owner &&
            server?.sandbox === undefined &&
            html`<div class="settings-label">Versions</div>
                <${Inline}><${VersionsSheet} /><//>`
        }`;
}

function HostSection({ embedder }) {
    return html`<div class="settings-rows">
        ${embedder.items.map(
            (
                each,
                index,
            ) => html`<${SettingsRow} key=${index} title=${each.label} detail=${each.hint ?? ""}>
                <${RowButton} label="Open" onClick=${each.run} />
            <//>`,
        )}
    </div>`;
}

/** The sections this person sees, in order, with a blank between groups (`gap`), as Claude's nav has them. */
function sections() {
    const { me, server } = store.state;
    const owner = me?.role === "owner";
    const embedder = hostMenu();
    const all = [
        {
            id: "account",
            label: "Account",
            icon: "user",
            keywords:
                "name profile identity tailscale owner sign out sign in another device phone qr code invite",
            body: () => html`<${AccountSection} />`,
        },
        {
            id: "usage",
            label: "Usage",
            icon: "chart",
            keywords: "spend cost limits running now board money",
            body: () => html`<${UsageSection} />`,
        },
        { gap: true },
        {
            id: "appearance",
            label: "Appearance",
            icon: "swatch",
            hint: lookLabel(),
            keywords: "theme light dark mode text size font look",
            body: () => html`<${Inline}><${AppearanceSheet} /><//>`,
        },
        {
            id: "notifications",
            label: "Notifications",
            icon: "bell",
            keywords: "pi finished approvals push alerts sound",
            body: () => html`<${Inline}><${NotificationsSheet} /><//>`,
        },
        !touch && {
            id: "shortcuts",
            label: "Keyboard shortcuts",
            icon: "keyboard",
            keywords: "keys hotkeys",
            body: () => html`<${Inline}><${ShortcutsSheet} /><//>`,
        },
        { gap: true },
        (owner && defaultsKept()) || modelRefreshAvailable()
            ? {
                  id: "models",
                  label: "Models",
                  icon: "sparkle",
                  keywords: "default model refresh models.json",
                  body: () => html`<${ModelsSection} />`,
              }
            : null,
        owner && {
            id: "providers",
            label: "Providers",
            icon: "key",
            keywords: "sign in api key login model providers",
            body: () => html`<${Inline}><${ProvidersSheet} /><//>`,
        },
        triggersOn() &&
            me?.role !== "viewer" && {
                id: "hooks",
                label: "Webhooks and watches",
                icon: "external",
                keywords: "github pull request triggers watch services",
                body: () => html`<${Inline}><${HooksSheet} /><//>`,
            },
        {
            id: "extensions",
            label: "Extensions",
            icon: "grid",
            keywords: `modules plugins ${extensionMenuItems()
                .map((each) => each.label)
                .join(" ")}`,
            body: () => html`<${ExtensionsSection} />`,
        },
        { gap: true },
        owner && (server?.supervised || server?.sandbox === undefined)
            ? {
                  id: "server",
                  label: "Server",
                  icon: "server",
                  keywords: "versions update go back dev instances restart release",
                  body: () => html`<${ServerSection} />`,
              }
            : null,
        embedder.items.length > 0 && {
            id: "host",
            label: embedder.title || "App",
            icon: "monitor",
            keywords: embedder.items.map((each) => each.label).join(" "),
            body: () => html`<${HostSection} embedder=${embedder} />`,
        },
    ].filter(Boolean);

    // No gap first, last, or twice in a row.
    return all.filter(
        (each, index) => !each.gap || (index > 0 && index < all.length - 1 && !all[index + 1].gap),
    );
}

/** Whether a section matches what is typed in the search. */
function matches(section, query) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const text = `${section.label} ${section.keywords ?? ""}`.toLowerCase();

    return words.every((word) => text.includes(word));
}

export function SettingsSheet() {
    const sheet = store.state.sheet;
    const [query, setQuery] = useState("");
    const pane = useRef(null);
    const phone = BOTTOM_SHEETS.matches;
    const list = sections();
    const found =
        query.trim() === "" ? list : list.filter((each) => !each.gap && matches(each, query));
    const asked = sheet?.section;
    // A phone shows the list until a section is picked; a wide screen always shows one.
    const current =
        list.find((each) => !each.gap && each.id === asked) ??
        (phone ? null : (list.find((each) => !each.gap && each.id === lastSection) ?? list[0]));

    lastSection = current?.id ?? lastSection;

    const pick = (id) => openSheet({ ...sheet, type: "settings", section: id });

    // A phone's back (a swipe, the browser's) from a section goes to the list of sections, not out of Settings.
    useBack(phone && Boolean(current), () => pick(null));

    useEffect(() => {
        if (pane.current) {
            pane.current.scrollTop = 0;
        }
    }, [current?.id]);

    const onSearchKey = (event) => {
        if (event.key === "Enter" && found.some((each) => !each.gap)) {
            event.preventDefault();
            pick(found.find((each) => !each.gap).id);
        }
    };

    const nav = html`<nav class="settings-nav" aria-label="Settings sections">
        <label class="settings-search">
            <${Icon} name="search" size=${16} />
            <input
                type="search"
                placeholder="Search"
                aria-label="Search settings"
                value=${query}
                autofocus=${!phone}
                onInput=${(event) => setQuery(event.currentTarget.value)}
                onKeyDown=${onSearchKey}
            />
        </label>
        <div class="settings-nav-list">
            ${found.map((each, index) =>
                each.gap
                    ? html`<hr key=${`gap-${index}`} class="settings-gap" />`
                    : html`<button
                          key=${each.id}
                          class=${`settings-nav-item ${each.id === current?.id ? "on" : ""}`}
                          aria-current=${each.id === current?.id ? "page" : undefined}
                          onClick=${() => pick(each.id)}
                      >
                          <${Icon} name=${each.icon} size=${18} />
                          <span>${each.label}</span>
                          ${phone && html`<${Icon} name="chevron" size=${16} class="settings-nav-go" />`}
                      </button>`,
            )}
            ${found.length === 0 && html`<p class="muted small settings-none">No settings match.</p>`}
        </div>
    </nav>`;

    const sheetHtml = html`<${Sheet}
        title=${phone && current ? current.label : "Settings"}
        onClose=${closeSheet}
        className=${`settings-sheet ${phone ? (current ? "settings-at-section" : "settings-at-list") : ""}`}
    >
        <div class="settings-layout">
            ${(!phone || !current) && nav}
            ${
                current &&
                html`<section class="settings-pane" ref=${pane} aria-label=${current.label}>
                    ${!phone && html`<h3 class="settings-title">${current.label}</h3>`}
                    <div class="settings-content" key=${current.id}>${current.body()}</div>
                </section>`
            }
        </div>
    <//>`;

    // On a phone, back from a section is the list of sections.
    return phone && current
        ? html`<${SheetBack.Provider} value=${() => pick(null)}>${sheetHtml}<//>`
        : sheetHtml;
}
