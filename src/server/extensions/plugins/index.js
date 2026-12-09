// Plugins' browser module: a place in the sidebar, after Scheduled, and a page like Claude's desktop Plugins page: a
// search, filters (All, Connectors, Skills, Extensions), an Add menu, the owner's plugins with a menu on each row, and
// suggested connectors. A connector signs in with a click: the browser goes to the server's sign-in and comes back to
// the app (`?mcp-sign-in=1`), where this module finishes it. It calls the app's own routes (`/api/extensions`,
// `/api/extension-settings/mcp`) and the MCP module's (`/api/x/mcp/…`) as the owner's tab does.
export const pocketApi = 2;

/** Lucide's plug icon. */
const PLUG_PATH = "M12 22v-5 M9 8V2 M15 8V2 M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z";
/** Lucide's list-filter icon. */
const FILTER_PATH = "M3 6h18 M7 12h10 M10 18h4";

/** The query the authorization server sends the browser back with (`CALLBACK_QUERY` in `mcp.ts`). */
const CALLBACK_QUERY = "mcp-sign-in";
const TABS = [
    ["all", "All"],
    ["connectors", "Connectors"],
    ["skills", "Skills"],
    ["extensions", "Extensions"],
];
/** How many rows a section shows under All, before its Show all. */
const PREVIEW = 4;

/**
 * MCP servers people often add. Most are remote, a streamable HTTP address: `key` is what an API key server needs instead
 * of a sign-in; `signInOnly` marks one that refuses API keys and takes only its OAuth sign-in. A `local` one is a program
 * this computer starts (like a Claude desktop extension), configured by its `fields`: each fills one variable of its
 * environment, a `secret` one through a secret key.
 */
const SUGGESTED = [
    {
        name: "notion",
        title: "Notion",
        url: "https://mcp.notion.com/mcp",
        description: "Search, read, and update Notion pages and databases",
        by: "Notion",
        // Notion's hosted server takes only its OAuth sign-in: an integration token (ntn_…) gets 403.
        signInOnly: true,
    },
    {
        name: "linear",
        title: "Linear",
        url: "https://mcp.linear.app/mcp",
        description: "Find, create, and update Linear issues and projects",
        by: "Linear",
    },
    {
        name: "sentry",
        title: "Sentry",
        url: "https://mcp.sentry.dev/mcp",
        description: "Look into Sentry errors, issues, and releases",
        by: "Sentry",
    },
    {
        name: "huggingface",
        title: "Hugging Face",
        url: "https://huggingface.co/mcp",
        description: "Search models, datasets, Spaces, and papers",
        by: "Hugging Face",
    },
    {
        name: "zotero",
        title: "Zotero",
        description:
            "Search and read your Zotero library: items, notes, annotations, and collections",
        by: "Zotero MCP (open source)",
        about: "https://github.com/54yyyu/zotero-mcp",
        // Through the Zotero web API, so it needs no Zotero app on this computer, only uv to fetch and run it.
        local: {
            command: "uvx",
            args: ["--from", "zotero-mcp-server", "zotero-mcp", "serve"],
            env: { ZOTERO_LOCAL: "false" },
        },
        fields: [
            {
                env: "ZOTERO_API_KEY",
                label: "API key",
                secret: true,
                hint: "Create a private key on zotero.org (Settings, Security, Applications). Read access is enough to search; allow write access too to let Pi add items and notes.",
                link: "https://www.zotero.org/settings/keys/new",
                linkLabel: "Create a key",
            },
            {
                env: "ZOTERO_LIBRARY_TYPE",
                label: "Library",
                choices: [
                    ["user", "My library"],
                    ["group", "A group library"],
                ],
            },
            {
                env: "ZOTERO_LIBRARY_ID",
                label: "Group ID",
                hint: "The number in the group's address on zotero.org.",
                pattern: "^[0-9]+$",
                bad: "Digits only.",
                // My library's ID is the key's own userID: Zotero tells it from the key.
                only: ["ZOTERO_LIBRARY_TYPE", "group"],
                fromKey: "zotero",
            },
        ],
    },
    {
        name: "alphaxiv",
        title: "alphaXiv",
        url: "https://api.alphaxiv.org/mcp/v1",
        description: "Search, read, and discuss arXiv papers",
        by: "alphaXiv",
    },
    {
        name: "deepwiki",
        title: "DeepWiki",
        url: "https://mcp.deepwiki.com/mcp",
        description: "Ask about public GitHub repositories' code and docs",
        by: "Cognition",
    },
    {
        name: "context7",
        title: "Context7",
        url: "https://mcp.context7.com/mcp",
        description: "Up-to-date documentation for libraries and frameworks",
        by: "Upstash",
    },
    {
        name: "github",
        title: "GitHub",
        url: "https://api.githubcopilot.com/mcp/",
        description: "Repositories, issues, and pull requests",
        by: "GitHub",
        key: "a GitHub personal access token",
    },
];

/** A call to the app's own routes, as its tabs make them. */
async function app(path, body, method) {
    const response = await fetch(`/api/${path}`, {
        method: method ?? (body === undefined ? "GET" : "POST"),
        headers: {
            "X-Pocket": "1",
            ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    let data = {};

    try {
        data = text ? JSON.parse(text) : {};
    } catch {
        data = { error: text };
    }

    if (!response.ok) {
        throw Object.assign(new Error(data.error ?? `HTTP ${response.status}`), {
            status: response.status,
        });
    }

    return data;
}

/** A name's own color, the same each time. */
function tint(name) {
    let hash = 0;

    for (const char of name) {
        hash = (hash * 31 + char.codePointAt(0)) | 0;
    }

    return `hsl(${Math.abs(hash) % 360} 55% 48%)`;
}

/** The servers JSON with one server set (or removed, with `entry` null). */
function withServer(text, name, entry) {
    let all = {};

    try {
        all = text.trim() ? JSON.parse(text) : {};
    } catch {
        throw new Error("The servers setting is not valid JSON: fix it in Extensions first.");
    }

    const servers = { ...(all.mcpServers ?? all) };

    if (entry === null) {
        delete servers[name];
    } else {
        servers[name] = entry;
    }

    return JSON.stringify({ mcpServers: servers }, null, 2);
}

/** Whether this is an http(s) address. */
function urlOk(url) {
    try {
        return ["https:", "http:"].includes(new URL(url).protocol);
    } catch {
        return false;
    }
}

/** The suggested server at this address, when it is one (whatever name it was added under). */
function suggestedAt(url) {
    const bare = (text) =>
        String(text ?? "")
            .trim()
            .replace(/\/+$/, "")
            .toLowerCase();

    return SUGGESTED.find((each) => bare(each.url) === bare(url));
}

/** Whether a local connector's field shows (and counts) for the values chosen so far. */
function shownField(field, values) {
    return !field.only || values[field.only[0]] === field.only[1];
}

/** The secret keys (key1…key4) a server's headers or env use, so they can be freed with it. */
function keysOf(entry) {
    const text = JSON.stringify([entry?.headers ?? {}, entry?.env ?? {}]);

    return [...new Set([...text.matchAll(/\$\{(key[1-4])\}/g)].map((match) => match[1]))];
}

/** The servers JSON as stored, and which secret keys are free. */
async function mcpSettings() {
    const shown = await app("extension-settings/mcp");

    return {
        text: String(shown.values?.servers ?? ""),
        freeKey: ["key1", "key2", "key3", "key4"].find((key) => !shown.set?.includes(key)),
    };
}

/** Wait until the MCP module loaded its new version: its servers list names (or no longer names) `name`. */
async function settled(name, present, most = 40) {
    for (let tries = 0; tries < most; tries += 1) {
        await new Promise((resolve) => setTimeout(resolve, 250));

        try {
            const data = await app("x/mcp/servers");

            if (data.servers.some((each) => each.name === name) === present) {
                return data;
            }
        } catch {
            // Still loading.
        }
    }

    return null;
}

/** Tabs of this app hear each other's sign-ins on this channel: the tab that started one learns that it ended. */
const CHANNEL = "pi-talaria-mcp-sign-in";

/**
 * A new tab for a server's sign-in, opened while the click is still being handled (a tab opened after an await is
 * blocked as a popup). It has no opener: the server's pages cannot reach this one. Null where the browser refused.
 */
function openTab() {
    const tab = window.open("", "_blank");

    if (tab === null) {
        return null;
    }

    try {
        tab.opener = null;
        tab.document.title = "Signing in…";
        tab.document.body.textContent = "Opening the sign-in…";
    } catch {
        // Not ours to write: it still goes to the sign-in.
    }

    return tab;
}

/**
 * Open a server's sign-in in a new tab, so the app stays where it was; it comes back to this app in that tab, which
 * finishes it, tells this tab, and closes. Where no tab could open, this tab goes there instead.
 */
async function signIn(pocket, name, tab = openTab()) {
    let started;

    try {
        started = await app(`x/mcp/servers/${encodeURIComponent(name)}/sign-in`, {
            origin: location.origin,
        });
    } catch (error) {
        tab?.close();

        throw error;
    }

    if (started.kind === "authorized") {
        tab?.close();
        pocket.notify("info", `${name}: the stored sign-in still works.`);

        return false;
    }

    if (tab && !tab.closed) {
        tab.location.href = started.authorizationUrl;
    } else {
        location.assign(started.authorizationUrl);
    }

    return true;
}

export default function (pocket) {
    const { html, useState, useEffect, useMemo, useRef, Icon, Loader, Switch } = pocket;

    if (pocket.me()?.role !== "owner") {
        return;
    }

    /** Everything the page lists, read again after each change. */
    const listeners = new Set();
    let latest = null;
    let loading = null;

    async function read() {
        const [mcp, skills, extensions] = await Promise.all([
            app("x/mcp/servers").catch((error) =>
                error.status === 404 ? { off: true, servers: [], problems: [] } : { error },
            ),
            pocket.api("skills").catch((error) => ({ error, skills: [] })),
            app("extensions").catch((error) => ({ error, modules: [] })),
        ]);

        latest = { mcp, skills, extensions, at: Date.now() };

        for (const listener of listeners) {
            listener(latest);
        }

        return latest;
    }

    const refresh = () => {
        loading ??= read().finally(() => {
            loading = null;
        });

        return loading;
    };

    function useData() {
        const [data, setData] = useState(latest);

        useEffect(() => {
            listeners.add(setData);
            void refresh();

            return () => listeners.delete(setData);
        }, []);

        return data;
    }

    // Back from a server's sign-in: finish it, and show the page.
    const query = new URLSearchParams(location.search);

    if (query.has(CALLBACK_QUERY)) {
        const address = location.href;

        query.delete(CALLBACK_QUERY);

        for (const name of ["code", "state", "iss", "error", "error_description", "error_uri"]) {
            query.delete(name);
        }

        const rest = query.toString();

        history.replaceState(history.state, "", `${location.pathname}${rest ? `?${rest}` : ""}`);
        void app("x/mcp/sign-in/complete", { url: address }).then(
            (done) => {
                // The tab that started it hears it; this tab, opened for the sign-in, closes when the browser lets it.
                try {
                    const channel = new BroadcastChannel(CHANNEL);

                    channel.postMessage({ signedIn: done.server, tools: done.tools });
                    channel.close();
                } catch {
                    // No channel: the other tab sees it when it reads the list again.
                }

                pocket.notify("info", `Signed in to ${done.server}: ${done.tools} tools.`);
                void settledSoon();
                setTimeout(() => window.close(), 600);
            },
            (error) => pocket.notify("error", error.message),
        );
        pocket.openPage("plugins");
    }

    // A sign-in that ended in another tab: say so here, and read the list again.
    if (typeof BroadcastChannel === "function") {
        const channel = new BroadcastChannel(CHANNEL);

        channel.onmessage = (event) => {
            const { signedIn, tools } = event.data ?? {};

            if (typeof signedIn === "string") {
                pocket.notify("info", `Signed in to ${signedIn}: ${Number(tools) || 0} tools.`);
                void settledSoon();
            }
        };

        pocket.onDispose(() => channel.close());
    }

    async function settledSoon() {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        await refresh();
    }

    /** A connector's line under its name. */
    function connectorLine(server) {
        const state =
            server.state === "connected"
                ? server.auth === "oauth" && server.signedIn
                    ? "Signed in"
                    : "Connected"
                : server.state === "signed-out"
                  ? "Not signed in"
                  : server.state === "off"
                    ? "Off"
                    : "Needs attention";

        return [
            "Connector",
            state,
            server.tools.length > 0 && `${server.tools.length} tools`,
        ].filter(Boolean);
    }

    /** What the page lists, as rows of one shape. */
    function rowsOf(data) {
        const connectors = (data?.mcp?.servers ?? []).map((server) => ({
            kind: "connector",
            key: `connector:${server.name}`,
            name: server.name,
            title: server.name,
            line: connectorLine(server),
            detail: server.description || server.url,
            item: server,
            warn: server.state === "error",
            action:
                server.state === "signed-out" && server.auth === "oauth"
                    ? { label: "Connect", run: () => signIn(pocket, server.name) }
                    : null,
            words: `${server.name} ${server.url} ${server.description}`,
        }));
        const skills = (data?.skills?.skills ?? []).map((skill) => ({
            kind: "skill",
            key: `skill:${skill.name}`,
            name: skill.name,
            title: skill.name,
            line: ["Skill", skill.source],
            detail: skill.description,
            item: skill,
            words: `${skill.name} ${skill.description}`,
        }));
        const extensions = (data?.extensions?.modules ?? []).map((module) => ({
            kind: "extension",
            key: `extension:${module.file}`,
            name: module.file,
            title: module.title,
            line: [
                "Extension",
                module.source === "built-in" ? "Built-in" : "Drop-in",
                module.error ? "Failed to load" : module.enabled ? "On" : "Off",
            ],
            detail: module.summary,
            item: module,
            warn: Boolean(module.error),
            words: `${module.title} ${module.file} ${module.summary}`,
        }));

        return { connectors, skills, extensions };
    }

    /** A plugin's mark: its first letter, in a color of its own. */
    function Mark({ name, kind }) {
        const letter = name.trim().charAt(0).toUpperCase() || "?";

        return html`<span
            class=${`plugins-mark plugins-mark-${kind}`}
            style=${`--mark:${tint(name)}`}
            aria-hidden="true"
        >
            ${letter}
        </span>`;
    }

    /** A row's own menu, under its ⋯. */
    function RowMenu({ items, onClose }) {
        const ref = useRef(null);

        useEffect(() => {
            const away = (event) => !ref.current?.contains(event.target) && onClose();
            const key = (event) => event.key === "Escape" && onClose();

            addEventListener("pointerdown", away, true);
            addEventListener("keydown", key, true);

            return () => {
                removeEventListener("pointerdown", away, true);
                removeEventListener("keydown", key, true);
            };
        }, []);

        return html`<div class="plugins-menu" role="menu" ref=${ref}>
            ${items.map(
                (item) =>
                    html`<button
                        type="button"
                        role="menuitem"
                        class=${item.danger ? "danger" : ""}
                        onClick=${(event) => {
                            event.stopPropagation();
                            onClose();
                            void item.run();
                        }}
                    >
                        ${item.label}
                    </button>`,
            )}
        </div>`;
    }

    /** What each row's ⋯ offers. */
    function menuOf(row, change) {
        if (row.kind === "connector") {
            const server = row.item;

            return [
                { label: "Details", run: () => pocket.openSheet("plugin", { row }) },
                server.auth === "oauth" && {
                    label: server.signedIn ? "Sign in again" : "Sign in",
                    run: () => signIn(pocket, server.name).catch(fail),
                },
                server.auth === "oauth" &&
                    server.signedIn && {
                        label: "Sign out",
                        run: () =>
                            change(() =>
                                app(
                                    `x/mcp/servers/${encodeURIComponent(server.name)}/sign-out`,
                                    {},
                                ),
                            ),
                    },
                {
                    label: "Refresh tools",
                    run: () =>
                        change(() =>
                            app(`x/mcp/servers/${encodeURIComponent(server.name)}/refresh`, {}),
                        ),
                },
                {
                    label: server.enabled ? "Turn off" : "Turn on",
                    run: () => change(() => setServer(server.name, { enabled: !server.enabled })),
                },
                {
                    label: "Remove",
                    danger: true,
                    run: () => change(() => removeServer(server.name)),
                },
            ].filter(Boolean);
        }

        if (row.kind === "skill") {
            return [
                { label: "View", run: () => pocket.openSheet("plugin", { row }) },
                {
                    label: "Copy path",
                    run: () => navigator.clipboard?.writeText(row.item.path),
                },
            ];
        }

        const module = row.item;

        return [
            { label: "Details", run: () => pocket.openSheet("plugin", { row }) },
            !module.required && {
                label: module.enabled ? "Turn off" : "Turn on",
                run: () =>
                    change(() =>
                        app(`extensions/${encodeURIComponent(module.file)}`, {
                            enabled: !module.enabled,
                        }),
                    ),
            },
            { label: "Settings in Extensions", run: () => pocket.openExtensions?.() },
        ].filter(Boolean);
    }

    const fail = (error) => pocket.notify("error", error.message);

    /** Change one field of a server in the settings' JSON. */
    async function setServer(name, fields) {
        const { text } = await mcpSettings();
        const all = JSON.parse(text || "{}");
        const servers = all.mcpServers ?? all;
        const next = { ...servers[name], ...fields };
        // A key the server no longer uses is freed.
        const freed = keysOf(servers[name]).filter((key) => !keysOf(next).includes(key));

        await app(
            "extension-settings/mcp",
            {
                servers: withServer(text, name, next),
                ...Object.fromEntries(freed.map((key) => [key, null])),
            },
            "PUT",
        );
        await settled(name, true);
    }

    async function removeServer(name) {
        const { text } = await mcpSettings();
        const all = JSON.parse(text || "{}");
        const freed = keysOf((all.mcpServers ?? all)[name]);

        await app(
            "extension-settings/mcp",
            {
                servers: withServer(text, name, null),
                ...Object.fromEntries(freed.map((key) => [key, null])),
            },
            "PUT",
        );
        await settled(name, false);
    }

    /** Drop a server's API key and sign in with OAuth instead (for one that refused the key). */
    async function signInInstead(name) {
        const tab = openTab();

        try {
            const { text } = await mcpSettings();
            const all = JSON.parse(text || "{}");
            const kept = Object.entries((all.mcpServers ?? all)[name]?.headers ?? {}).filter(
                ([header]) => header.toLowerCase() !== "authorization",
            );

            await setServer(name, {
                headers: kept.length > 0 ? Object.fromEntries(kept) : undefined,
            });
        } catch (error) {
            tab?.close();

            throw error;
        }

        await signIn(pocket, name, tab);
    }

    /** Add a server; one that signs in goes to its sign-in at once, in `tab` (opened by the click). */
    async function addServer({ name, url, description, key }, tab = null) {
        const { text, freeKey } = await mcpSettings();
        const entry = { url, ...(description ? { description } : {}) };
        const change = {};

        if (key) {
            if (freeKey === undefined) {
                throw new Error("All four secret keys are in use: free one in Extensions first.");
            }

            entry.headers = { Authorization: `Bearer \${${freeKey}}` };
            change[freeKey] = key;
        }

        change.servers = withServer(text, name, entry);
        await app("extension-settings/mcp", change, "PUT");

        const data = await settled(name, true);
        const server = data?.servers.find((each) => each.name === name);

        await refresh();

        if (server?.state === "signed-out" && server.auth === "oauth") {
            await signIn(pocket, name, tab);
        } else {
            tab?.close();
        }

        return server;
    }

    /**
     * Add a local program (a suggested one's launch), its fields filled: plain ones go in its env as they are, secret
     * ones into free secret keys that its env names.
     */
    async function addLocalServer({ name, description, launch, fields, values }) {
        const { text } = await mcpSettings();
        const shown = await app("extension-settings/mcp");
        const free = ["key1", "key2", "key3", "key4"].filter((key) => !shown.set?.includes(key));
        const env = { ...(launch.env ?? {}) };
        const change = {};

        for (const field of fields) {
            let value = String(values[field.env] ?? "").trim();

            if (!shownField(field, values)) {
                if (!field.fromKey) {
                    continue;
                }

                const secret = fields.find((each) => each.secret);
                const found = await app(`x/plugins/${field.fromKey}-key`, {
                    key: String(values[secret.env] ?? "").trim(),
                });

                value = String(found.id);
            }

            if (field.secret) {
                const key = free.shift();

                if (key === undefined) {
                    throw new Error(
                        "All four secret keys are in use: free one in Extensions first.",
                    );
                }

                env[field.env] = `\${${key}}`;
                change[key] = value;
            } else {
                env[field.env] = value;
            }
        }

        const entry = {
            command: launch.command,
            args: launch.args ?? [],
            env,
            ...(description ? { description } : {}),
        };

        change.servers = withServer(text, name, entry);
        await app("extension-settings/mcp", change, "PUT");

        // Its first start fetches the program: up to a minute.
        const data = await settled(name, true, 240);

        await refresh();

        return data?.servers.find((each) => each.name === name);
    }

    /** One plugin: its mark, name, and line; its action; its ⋯ menu. A click opens its details. */
    function Row({ row, change }) {
        const [menu, setMenu] = useState(false);
        const [busy, setBusy] = useState(false);

        return html`<div
            class=${`plugins-row ${row.warn ? "warn" : ""}`}
            role="button"
            tabindex="0"
            onClick=${() => pocket.openSheet("plugin", { row })}
            onKeyDown=${(event) => event.key === "Enter" && pocket.openSheet("plugin", { row })}
        >
            <${Mark} name=${row.title} kind=${row.kind} />
            <div class="plugins-row-text">
                <div class="plugins-row-title">${row.title}</div>
                <div class="plugins-row-line">
                    ${row.line.map(
                        (part, at) =>
                            html`${at > 0 && html`<span class="plugins-dot">·</span>`}<span
                                    >${part}</span
                                >`,
                    )}
                </div>
            </div>
            ${
                row.action &&
                html`<button
                    type="button"
                    class="button small plugins-connect"
                    disabled=${busy}
                    onClick=${(event) => {
                        event.stopPropagation();
                        setBusy(true);
                        Promise.resolve(row.action.run())
                            .catch(fail)
                            .finally(() => setBusy(false));
                    }}
                >
                    ${row.action.label}
                </button>`
            }
            <div class="plugins-row-more">
                <button
                    type="button"
                    class="icon-button"
                    aria-label=${`${row.title}: more`}
                    aria-haspopup="menu"
                    onClick=${(event) => {
                        event.stopPropagation();
                        setMenu(!menu);
                    }}
                >
                    <${Icon} name="more" size=${16} />
                </button>
                ${menu && html`<${RowMenu} items=${menuOf(row, change)} onClose=${() => setMenu(false)} />`}
            </div>
        </div>`;
    }

    /** A titled group of rows; under All it shows the first few and a Show all. */
    function Section({ title, rows, limit, onAll, change, empty = null }) {
        if (rows.length === 0 && empty === null) {
            return null;
        }

        const shown = limit === undefined ? rows : rows.slice(0, limit);

        return html`<section class="plugins-section">
            <div class="plugins-section-head">
                <h3>${title}</h3>
                ${
                    limit !== undefined &&
                    rows.length > limit &&
                    html`<button type="button" class="plugins-all" onClick=${onAll}>
                        Show all ${rows.length} →
                    </button>`
                }
            </div>
            ${
                rows.length === 0
                    ? html`<p class="muted small plugins-empty">${empty}</p>`
                    : html`<div class="plugins-list">
                          ${shown.map((row) => html`<${Row} key=${row.key} row=${row} change=${change} />`)}
                      </div>`
            }
        </section>`;
    }

    /** Suggested connectors not yet added, two to a line as Claude's directory shows them. */
    function Suggested({ added, query, onAdd }) {
        const words = query.trim().toLowerCase();
        const list = SUGGESTED.filter(
            (each) =>
                !added.has(each.name) &&
                (!words || `${each.title} ${each.description}`.toLowerCase().includes(words)),
        );

        if (list.length === 0) {
            return null;
        }

        return html`<section class="plugins-section">
            <div class="plugins-section-head"><h3>Suggested connectors</h3></div>
            <div class="plugins-grid">
                ${list.map(
                    (each) =>
                        html`<button
                            type="button"
                            class="plugins-card"
                            key=${each.name}
                            onClick=${() => onAdd(each)}
                        >
                            <${Mark} name=${each.title} kind="connector" />
                            <span class="plugins-card-text">
                                <span class="plugins-row-title">${each.title}</span>
                                <span class="plugins-card-detail">${each.description}</span>
                                <span class="plugins-row-line"
                                    >Connector<span class="plugins-dot">·</span>By ${each.by}</span
                                >
                            </span>
                            <span class="plugins-card-add" aria-hidden="true"
                                ><${Icon} name="plus" size=${15}
                            /></span>
                        </button>`,
                )}
            </div>
        </section>`;
    }

    /** The Add button and its menu. */
    function Add() {
        const [open, setOpen] = useState(false);
        const items = [
            { label: "Add connector", run: () => pocket.openSheet("add-connector", {}) },
            { label: "Add skill", run: () => pocket.openSheet("add-skill", {}) },
            { label: "Add extension", run: () => pocket.openSheet("add-extension", {}) },
        ];

        return html`<div class="plugins-add">
            <button
                type="button"
                class="button primary plugins-add-button"
                aria-haspopup="menu"
                onClick=${() => setOpen(!open)}
            >
                Add <${Icon} name="down" size=${14} />
            </button>
            ${open && html`<${RowMenu} items=${items} onClose=${() => setOpen(false)} />`}
        </div>`;
    }

    function Plugins() {
        const data = useData();
        const [tab, setTab] = useState("all");
        const [query, setQuery] = useState("");
        const [sort, setSort] = useState(false);
        const [busy, setBusy] = useState(false);
        const all = useMemo(() => rowsOf(data), [data]);

        // A change, then the lists read again; what fails shows in a notice.
        const change = async (run) => {
            setBusy(true);

            try {
                await run();
            } catch (error) {
                fail(error);
            } finally {
                await refresh();
                setBusy(false);
            }
        };

        if (!data) {
            return html`<${Loader} label="Reading your plugins" />`;
        }

        const words = query.trim().toLowerCase();

        const keep = (rows) => {
            const found = words
                ? rows.filter((row) => row.words.toLowerCase().includes(words))
                : rows;

            return sort ? [...found].sort((a, b) => a.title.localeCompare(b.title)) : found;
        };

        const connectors = keep(all.connectors);
        const skills = keep(all.skills);
        const extensions = keep(all.extensions);
        const limit = tab === "all" && !words ? PREVIEW : undefined;
        const shows = (which) => tab === "all" || tab === which;
        const mcp = data.mcp;
        const addSuggested = (each) =>
            each.local
                ? pocket.openSheet("add-local", { preset: each })
                : pocket.openSheet("add-connector", {
                      preset: {
                          name: each.name,
                          url: each.url,
                          description: each.description,
                          key: each.key,
                      },
                  });

        return html`<div class=${`plugins ${busy ? "busy" : ""}`}>
            <div class="plugins-bar">
                <label class="plugins-search">
                    <${Icon} name="search" size=${15} />
                    <input
                        type="search"
                        placeholder="Search"
                        aria-label="Search plugins"
                        value=${query}
                        onInput=${(event) => setQuery(event.currentTarget.value)}
                    />
                </label>
                <div class="plugins-tabs" role="tablist">
                    ${TABS.map(
                        ([id, label]) =>
                            html`<button
                                type="button"
                                role="tab"
                                aria-selected=${tab === id ? "true" : "false"}
                                class=${tab === id ? "on" : ""}
                                onClick=${() => setTab(id)}
                            >
                                ${label}
                            </button>`,
                    )}
                </div>
                <button
                    type="button"
                    class=${`icon-button plugins-sort ${sort ? "on" : ""}`}
                    title=${sort ? "Sorted by name" : "Sort by name"}
                    aria-label="Sort by name"
                    aria-pressed=${sort}
                    onClick=${() => setSort(!sort)}
                >
                    <${Icon} path=${FILTER_PATH} size=${16} />
                </button>
                <${Add} />
            </div>

            ${
                mcp.off &&
                shows("connectors") &&
                html`<div class="plugins-note">
                    <span>MCP connectors are off.</span>
                    <button
                        type="button"
                        class="button small"
                        onClick=${() => change(() => app("extensions/mcp.ts", { enabled: true }))}
                    >
                        Turn on
                    </button>
                </div>`
            }
            ${
                (mcp.problems ?? []).length > 0 &&
                shows("connectors") &&
                html`<div class="plugins-note warn">
                    ${mcp.problems.map((problem) => html`<div>${problem}</div>`)}
                </div>`
            }
            ${mcp.error && html`<div class="error-box small">${mcp.error.message}</div>`}
            ${
                shows("connectors") &&
                html`<${Section}
                    title=${tab === "all" ? "Your connectors" : "Connectors"}
                    rows=${connectors}
                    limit=${limit}
                    onAll=${() => setTab("connectors")}
                    change=${change}
                    empty=${
                        words
                            ? "No connector matches."
                            : "No connectors yet. Add one, or pick a suggested one below."
                    }
                />`
            }
            ${
                shows("skills") &&
                html`<${Section}
                    title="Skills"
                    rows=${skills}
                    limit=${limit}
                    onAll=${() => setTab("skills")}
                    change=${change}
                    empty=${words ? "No skill matches." : `No skills yet. Add one, or put a skill's folder in ${data.skills.folder ?? "~/.pi/agent/skills"}.`}
                />`
            }
            ${
                shows("extensions") &&
                html`<${Section}
                    title="Extensions"
                    rows=${extensions}
                    limit=${limit}
                    onAll=${() => setTab("extensions")}
                    change=${change}
                    empty=${words ? "No extension matches." : null}
                />`
            }
            ${
                shows("connectors") &&
                !mcp.off &&
                html`<${Suggested}
                    added=${new Set(all.connectors.map((row) => row.name))}
                    query=${query}
                    onAdd=${addSuggested}
                />`
            }
        </div>`;
    }

    /** A plugin's details: a connector's state, sign-in, and tools; a skill's SKILL.md; a module's parts. */
    function PluginSheet({ row, close }) {
        const data = useData();
        const fresh = useMemo(() => {
            const rows = rowsOf(data);

            return (
                [...rows.connectors, ...rows.skills, ...rows.extensions].find(
                    (each) => each.key === row.key,
                ) ?? row
            );
        }, [data]);

        return html`<div class="plugins-detail">
            <div class="plugins-detail-head">
                <${Mark} name=${fresh.title} kind=${fresh.kind} />
                <div>
                    <div class="plugins-detail-title">${fresh.title}</div>
                    <div class="plugins-row-line">
                        ${fresh.line.map(
                            (part, at) =>
                                html`${at > 0 && html`<span class="plugins-dot">·</span>`}<span
                                        >${part}</span
                                    >`,
                        )}
                    </div>
                </div>
            </div>
            ${
                fresh.kind === "connector"
                    ? html`<${ConnectorDetail} server=${fresh.item} close=${close} />`
                    : fresh.kind === "skill"
                      ? html`<${SkillDetail} skill=${fresh.item} />`
                      : html`<${ExtensionDetail} module=${fresh.item} />`
            }
        </div>`;
    }

    function ConnectorDetail({ server, close }) {
        const [busy, setBusy] = useState(false);
        const [pasted, setPasted] = useState("");

        const act = async (run) => {
            setBusy(true);

            try {
                await run();
            } catch (error) {
                fail(error);
            } finally {
                await refresh();
                setBusy(false);
            }
        };

        const name = encodeURIComponent(server.name);

        return html`<div class="plugins-detail-body">
            ${server.description && html`<p>${server.description}</p>`}
            <dl class="plugins-facts">
                <dt>${server.local ? "Runs" : "Address"}</dt>
                <dd class="mono">${server.url}</dd>
                <dt>Sign-in</dt>
                <dd>
                    ${
                        server.auth === "oauth"
                            ? server.signedIn
                                ? "Signed in with OAuth"
                                : "OAuth, not signed in"
                            : server.local
                              ? "A program on this computer, its keys in its settings"
                              : "API key in a header"
                    }
                </dd>
                <dt>State</dt>
                <dd>${server.state}${server.detail ? `: ${server.detail}` : ""}</dd>
                <dt>Tools load</dt>
                <dd>
                    ${
                        {
                            deferred: "When Pi searches for them (tool search)",
                            direct: "Always, with every request",
                            codemode: "From codemode scripts",
                            hidden: "Never",
                        }[server.exposure] ?? server.exposure
                    }
                </dd>
            </dl>
            <div class="plugins-actions">
                ${
                    server.auth === "oauth" &&
                    html`<button
                        type="button"
                        class="button primary small"
                        disabled=${busy}
                        onClick=${() => act(() => signIn(pocket, server.name))}
                    >
                        ${server.signedIn ? "Sign in again" : "Sign in"}
                    </button>`
                }
                ${
                    server.auth === "oauth" &&
                    server.signedIn &&
                    html`<button
                        type="button"
                        class="button small"
                        disabled=${busy}
                        onClick=${() => act(() => app(`x/mcp/servers/${name}/sign-out`, {}))}
                    >
                        Sign out
                    </button>`
                }
                ${
                    server.auth === "header" &&
                    server.state === "error" &&
                    html`<button
                        type="button"
                        class="button primary small"
                        disabled=${busy}
                        onClick=${() => act(() => signInInstead(server.name))}
                    >
                        Sign in instead
                    </button>`
                }
                <button
                    type="button"
                    class="button small"
                    disabled=${busy}
                    onClick=${() => act(() => app(`x/mcp/servers/${name}/refresh`, {}))}
                >
                    Refresh tools
                </button>
                <button
                    type="button"
                    class="button small danger"
                    disabled=${busy}
                    onClick=${() =>
                        act(async () => {
                            await removeServer(server.name);
                            close();
                        })}
                >
                    Remove
                </button>
            </div>
            ${
                server.signingIn &&
                html`<div class="plugins-paste">
                    <div class="small muted">
                        A sign-in waits. If the browser did not come back to this app (another
                        device, a blocked page), paste the address it ended on:
                    </div>
                    <div class="plugins-paste-row">
                        <input
                            class="input"
                            placeholder="https://…?code=…&state=…"
                            value=${pasted}
                            onInput=${(event) => setPasted(event.currentTarget.value)}
                        />
                        <button
                            type="button"
                            class="button small"
                            disabled=${busy || !pasted.trim()}
                            onClick=${() =>
                                act(async () => {
                                    const done = await app("x/mcp/sign-in/complete", {
                                        url: pasted,
                                        server: server.name,
                                    });

                                    pocket.notify(
                                        "info",
                                        `Signed in to ${done.server}: ${done.tools} tools.`,
                                    );
                                    setPasted("");
                                    await settledSoon();
                                })}
                        >
                            Finish
                        </button>
                    </div>
                </div>`
            }
            <h4>Tools${server.tools.length > 0 ? ` (${server.tools.length})` : ""}</h4>
            ${
                server.tools.length === 0
                    ? html`<p class="muted small">
                          ${
                              server.state === "signed-out"
                                  ? "Sign in to see its tools."
                                  : "No tools listed yet."
                          }
                      </p>`
                    : html`<ul class="plugins-tools">
                          ${server.tools.map(
                              (tool) =>
                                  html`<li key=${tool.name}>
                                      <div class="plugins-tool-name">
                                          <span class="mono">${tool.name}</span>
                                          ${tool.readOnly && html`<span class="plugins-tag">read-only</span>`}
                                          ${
                                              tool.exposure === "hidden" &&
                                              html`<span class="plugins-tag">hidden</span>`
                                          }
                                      </div>
                                      ${
                                          tool.description &&
                                          html`<div class="small muted plugins-tool-text">
                                              ${tool.description}
                                          </div>`
                                      }
                                  </li>`,
                          )}
                      </ul>`
            }
        </div>`;
    }

    function SkillDetail({ skill }) {
        const [shown, setShown] = useState(null);
        const [error, setError] = useState(null);

        useEffect(() => {
            pocket
                .api(`skills/${encodeURIComponent(skill.name)}`)
                .then(setShown, (failure) => setError(failure.message));
        }, [skill.name]);

        return html`<div class="plugins-detail-body">
            <p>${skill.description}</p>
            <dl class="plugins-facts">
                <dt>File</dt>
                <dd class="mono">${skill.path}</dd>
                <dt>Used</dt>
                <dd>
                    ${skill.modelInvoked ? "When Pi judges it fits, or when you name it" : "Only when you name it"}
                </dd>
            </dl>
            ${error && html`<div class="error-box small">${error}</div>`}
            ${!shown && !error && html`<${Loader} label="Reading SKILL.md" />`}
            ${
                shown &&
                html`<pre class="plugins-skill">${shown.text}${shown.cut ? "\n…" : ""}</pre>`
            }
        </div>`;
    }

    function ExtensionDetail({ module }) {
        const [busy, setBusy] = useState(false);
        const tools = module.extensions?.flatMap((each) => each.tools) ?? [];

        const toggle = async () => {
            setBusy(true);

            try {
                await app(`extensions/${encodeURIComponent(module.file)}`, {
                    enabled: !module.enabled,
                });
            } catch (error) {
                fail(error);
            } finally {
                await refresh();
                setBusy(false);
            }
        };

        return html`<div class="plugins-detail-body">
            <p>${module.summary}</p>
            ${module.error && html`<div class="error-box small">${module.error}</div>`}
            <dl class="plugins-facts">
                <dt>File</dt>
                <dd class="mono">${module.path ?? module.file}</dd>
                ${
                    tools.length > 0 &&
                    html`<dt>Tools</dt>
                        <dd class="mono">${tools.join(", ")}</dd>`
                }
                ${
                    (module.web?.commands ?? []).length > 0 &&
                    html`<dt>Commands</dt>
                        <dd class="mono">${module.web.commands.join(", ")}</dd>`
                }
            </dl>
            <div class="plugins-actions">
                ${
                    !module.required &&
                    html`<span class="plugins-switch">
                        <${Switch}
                            on=${module.enabled}
                            disabled=${busy}
                            onChange=${toggle}
                            label=${`${module.title}: on`}
                        />
                        <span>${module.enabled ? "On" : "Off"}</span>
                    </span>`
                }
                <button
                    type="button"
                    class="button small"
                    onClick=${() => pocket.openExtensions?.()}
                >
                    Settings in Extensions
                </button>
            </div>
        </div>`;
    }

    /** Add a remote MCP server: its name, address, and a key when it takes one instead of a sign-in. */
    function AddConnector({ preset, close }) {
        const [name, setName] = useState(preset?.name ?? "");
        const [url, setUrl] = useState(preset?.url ?? "");
        const [description, setDescription] = useState(preset?.description ?? "");
        const [keyWanted, setUseKey] = useState(Boolean(preset?.key));
        // A known server that takes only its sign-in (Notion's): no API key option, whatever its name.
        const known = urlOk(url) ? suggestedAt(url) : undefined;
        const signInOnly = Boolean(known?.signInOnly);
        const useKey = keyWanted && !signInOnly;
        const [key, setKey] = useState("");
        const [busy, setBusy] = useState(false);
        const [error, setError] = useState(null);
        const nameOk = /^[A-Za-z0-9_-]{1,40}$/.test(name);
        const addressOk = urlOk(url);

        const save = async (event) => {
            event.preventDefault();
            setBusy(true);
            setError(null);

            // Opened now, while the click is handled: after the awaits below, a browser blocks it as a popup.
            const tab = useKey ? null : openTab();

            try {
                const server = await addServer(
                    {
                        name,
                        url,
                        description: description.trim(),
                        key: useKey ? key.trim() : "",
                    },
                    tab,
                );

                close();

                if (server?.state === "signed-out") {
                    pocket.notify("info", `Added ${name}: finish signing in in the new tab.`);
                    await refresh();
                } else {
                    pocket.notify(
                        server?.state === "connected" ? "info" : "warning",
                        server?.state === "connected"
                            ? `Added ${name}: ${server.tools.length} tools.`
                            : `Added ${name}: ${server?.detail ?? "it did not load yet"}.`,
                    );
                }
            } catch (failure) {
                tab?.close();
                setError(failure.message);
            } finally {
                setBusy(false);
            }
        };

        return html`<form class="plugins-form" autocomplete="off" data-1p-ignore onSubmit=${save}>
            <p class="muted small">
                A remote MCP server (streamable HTTP). Its tools become Pi's, named${" "}
                <span class="mono">mcp__${name || "name"}__…</span>. One that signs in with OAuth
                opens its sign-in when you add it.
            </p>
            <label class="small" for="plugins-name">Name</label>
            <input
                id="plugins-name"
                class="input"
                placeholder="notion"
                value=${name}
                onInput=${(event) => setName(event.currentTarget.value.trim())}
            />
            ${name && !nameOk && html`<div class="small plugins-bad">Letters, digits, - and _, up to 40.</div>`}
            <label class="small" for="plugins-url">Address</label>
            <input
                id="plugins-url"
                class="input"
                placeholder="https://example.com/mcp"
                value=${url}
                onInput=${(event) => setUrl(event.currentTarget.value.trim())}
            />
            <label class="small" for="plugins-description">What it is for (optional)</label>
            <input
                id="plugins-description"
                class="input"
                value=${description}
                onInput=${(event) => setDescription(event.currentTarget.value)}
            />
            ${
                signInOnly
                    ? html`<div class="small muted">
                          ${known.title} signs in with your ${known.title} account (OAuth). It does
                          not take an API key or integration token.
                      </div>`
                    : html`<label class="plugins-check">
                          <input
                              type="checkbox"
                              checked=${useKey}
                              onChange=${(event) => setUseKey(event.currentTarget.checked)}
                          />
                          <span>It takes an API key instead of a sign-in</span>
                      </label>`
            }
            ${
                useKey &&
                // A text field drawn as dots, not type="password": password managers (1Password, LastPass,
                // Bitwarden) would offer to save it as a login.
                html`<input
                    class="input plugins-secret"
                    type="text"
                    name="mcp-api-key"
                    autocomplete="off"
                    autocapitalize="off"
                    autocorrect="off"
                    spellcheck=${false}
                    data-1p-ignore
                    data-lpignore="true"
                    data-bwignore
                    data-form-type="other"
                    placeholder=${preset?.key ? `Paste ${preset.key}` : "API key or token"}
                    value=${key}
                    onInput=${(event) => setKey(event.currentTarget.value)}
                />`
            }
            ${error && html`<div class="error-box small">${error}</div>`}
            <div class="plugins-actions">
                <button
                    type="submit"
                    class="button primary"
                    disabled=${busy || !nameOk || !addressOk || (useKey && !key.trim())}
                >
                    ${busy ? "Adding…" : useKey ? "Add" : "Add and sign in"}
                </button>
                <button type="button" class="button" onClick=${close}>Cancel</button>
            </div>
        </form>`;
    }

    /** Add a suggested local connector: what it runs, and its fields (a key, an ID, a choice). */
    function AddLocal({ preset, close }) {
        const fields = preset.fields ?? [];
        const [values, setValues] = useState(() =>
            Object.fromEntries(fields.map((field) => [field.env, field.choices?.[0]?.[0] ?? ""])),
        );
        const [busy, setBusy] = useState(false);
        const [error, setError] = useState(null);
        const wrong = (field) =>
            field.pattern &&
            values[field.env].trim() &&
            !new RegExp(field.pattern).test(values[field.env].trim());
        const ready = fields.every(
            (field) => !shownField(field, values) || (values[field.env].trim() && !wrong(field)),
        );
        const set = (env, value) => setValues((now) => ({ ...now, [env]: value }));
        const runs = [preset.local.command, ...(preset.local.args ?? [])].join(" ");

        const save = async (event) => {
            event.preventDefault();
            setBusy(true);
            setError(null);

            try {
                const server = await addLocalServer({
                    name: preset.name,
                    description: preset.description,
                    launch: preset.local,
                    fields,
                    values,
                });

                close();
                pocket.notify(
                    server?.state === "connected" ? "info" : "warning",
                    server?.state === "connected"
                        ? `Added ${preset.title}: ${server.tools.length} tools.`
                        : `Added ${preset.title}: ${server?.detail ?? "it did not start yet"}.`,
                );
            } catch (failure) {
                setError(failure.message);
            } finally {
                setBusy(false);
            }
        };

        return html`<form class="plugins-form" autocomplete="off" data-1p-ignore onSubmit=${save}>
            <p class="muted small">
                ${preset.description}. It runs on this computer as${" "}
                <span class="mono">${runs}</span>, and its tools become Pi's, named${" "}
                <span class="mono">mcp__${preset.name}__…</span>.${" "}
                ${preset.about && html`<a href=${preset.about} target="_blank" rel="noreferrer">About it</a>`}
            </p>
            ${fields.map((field) => {
                const id = `plugins-local-${field.env}`;

                if (!shownField(field, values)) {
                    return null;
                }

                return html`<label class="small" for=${id}>${field.label}</label> ${
                        field.choices
                            ? html`<select
                                  id=${id}
                                  class="input"
                                  value=${values[field.env]}
                                  onChange=${(event) => set(field.env, event.currentTarget.value)}
                              >
                                  ${field.choices.map(
                                      ([value, label]) =>
                                          html`<option value=${value}>${label}</option>`,
                                  )}
                              </select>`
                            : // A secret is a text field drawn as dots, not type="password", so password managers leave it.
                              html`<input
                                  id=${id}
                                  class=${`input ${field.secret ? "plugins-secret" : ""}`}
                                  type="text"
                                  autocomplete="off"
                                  autocapitalize="off"
                                  autocorrect="off"
                                  spellcheck=${false}
                                  data-1p-ignore
                                  data-lpignore="true"
                                  data-bwignore
                                  data-form-type="other"
                                  value=${values[field.env]}
                                  onInput=${(event) => set(field.env, event.currentTarget.value)}
                              />`
                    }
                    ${wrong(field) && html`<div class="small plugins-bad">${field.bad}</div>`}
                    ${
                        (field.hint || field.link) &&
                        html`<div class="small muted">
                            ${field.hint}
                            ${
                                field.link &&
                                html` <a href=${field.link} target="_blank" rel="noreferrer"
                                    >${field.linkLabel ?? "Open"}</a
                                >`
                            }
                        </div>`
                    }`;
            })}
            ${error && html`<div class="error-box small">${error}</div>`}
            <div class="plugins-actions">
                <button type="submit" class="button primary" disabled=${busy || !ready}>
                    ${busy ? "Adding… (the first start fetches it)" : "Add"}
                </button>
                <button type="button" class="button" onClick=${close}>Cancel</button>
            </div>
        </form>`;
    }

    /** Add a skill from its SKILL.md, into Pi's own skills folder. */
    function AddSkill({ close }) {
        const [name, setName] = useState("");
        const [text, setText] = useState(
            "---\nname: my-skill\ndescription: What it does, and when Pi should use it.\n---\n\n# My skill\n\n",
        );
        const [busy, setBusy] = useState(false);
        const [error, setError] = useState(null);

        const save = async (event) => {
            event.preventDefault();
            setBusy(true);
            setError(null);

            try {
                await pocket.api("skills", {
                    name,
                    text: text.replace(/^name: .*$/m, `name: ${name}`),
                });
                await refresh();
                pocket.notify("info", `Added the skill ${name}.`);
                close();
            } catch (failure) {
                setError(failure.message);
            } finally {
                setBusy(false);
            }
        };

        return html`<form class="plugins-form" onSubmit=${save}>
            <p class="muted small">
                A skill is a folder with a SKILL.md: what it is for, then how to do it. Pi reads its
                description in every session, and the whole file when the work needs it. This one
                goes in
                <span class="mono">${latest?.skills?.folder ?? "~/.pi/agent/skills"}</span>.
            </p>
            <label class="small" for="plugins-skill-name">Name</label>
            <input
                id="plugins-skill-name"
                class="input"
                placeholder="my-skill"
                value=${name}
                onInput=${(event) => setName(event.currentTarget.value.trim().toLowerCase())}
            />
            <label class="small" for="plugins-skill-text">SKILL.md</label>
            <textarea
                id="plugins-skill-text"
                class="input mono plugins-textarea"
                rows="12"
                value=${text}
                onInput=${(event) => setText(event.currentTarget.value)}
            ></textarea>
            ${error && html`<div class="error-box small">${error}</div>`}
            <div class="plugins-actions">
                <button type="submit" class="button primary" disabled=${busy || !name}>
                    Add skill
                </button>
                <button type="button" class="button" onClick=${close}>Cancel</button>
            </div>
        </form>`;
    }

    /** Extensions are modules in a folder: where to put one, and the sheet that turns them on. */
    function AddExtension({ close }) {
        const folder = latest?.extensions?.dropIns ?? "~/.pi-talaria/extensions";

        return html`<div class="plugins-form">
            <p>
                An extension is a TypeScript module that adds tools, commands, pages, or panels. Put
                its
                <span class="mono">.ts</span> file in
            </p>
            <pre class="plugins-skill">${folder}</pre>
            <p class="muted small">
                It shows under Extensions, off until you turn it on. Or ask Pi to write one: it
                knows the extension API.
            </p>
            <div class="plugins-actions">
                <button
                    type="button"
                    class="button primary"
                    onClick=${() => {
                        close();
                        pocket.openExtensions?.();
                    }}
                >
                    Open Extensions
                </button>
                <button type="button" class="button" onClick=${close}>Close</button>
            </div>
        </div>`;
    }

    pocket.style("style.css");
    pocket.page({ id: "plugins", title: "Plugins", component: Plugins });
    pocket.sheet({ id: "plugin", title: "Plugin", component: PluginSheet });
    pocket.sheet({ id: "add-connector", title: "Add connector", component: AddConnector });
    pocket.sheet({ id: "add-local", title: "Add connector", component: AddLocal });
    pocket.sheet({ id: "add-skill", title: "Add skill", component: AddSkill });
    pocket.sheet({ id: "add-extension", title: "Add extension", component: AddExtension });
    pocket.rail({
        id: "plugins",
        title: "Plugins",
        iconPath: PLUG_PATH,
        page: "plugins",
        last: true,
    });
    pocket.launcher({
        id: "plugins",
        label: "Plugins",
        detail: "Connectors (MCP), skills, and extensions",
        iconPath: PLUG_PATH,
        keywords: ["mcp", "connector", "skill", "extension", "plugin", "sign in"],
        page: "plugins",
    });
}
