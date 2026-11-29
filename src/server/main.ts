#!/usr/bin/env node
/**
 * Pi Pocket server. Run it through `bin/pi-pocket.js`, which restarts it when the app asks to (exit code 75).
 *
 *   node bin/pi-pocket.js [--host 127.0.0.1] [--port 8787 | --socket PATH] [--cwd DIR] [--data DIR] [--rotate-token]
 *       [--sandbox [LABEL]]
 *
 * `--sandbox` (or PI_TALARIA_SANDBOX=LABEL) runs a dev instance on a copy of the data: nothing in it reaches outside
 * (`sandbox.ts`).
 *
 * Under the launcher (PI_POCKET_LAUNCHER=1 with an IPC channel) the server reports `ready` instead of printing its
 * sign-in links, and takes `access` messages that say how other devices reach it (a tunnel's public URL).
 */
import { chmodSync, existsSync, mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { join, resolve } from "node:path";
// Only types from the app here: its modules load below, after the signal handlers (loading takes a moment).
import type { AccessInfo, PocketApp } from "./app.ts";
import { APP_ROOT, dataDir } from "./config.ts";
import type { createHandler } from "./http.ts";
import {
    claimSocket,
    parseSocketPath,
    prepareSocketPath,
    socketArgument,
    SocketPathError,
} from "./socket-path.ts";
import { DATA_VERSION, READABLE_FROM } from "./data-version.ts";
import { noteDataVersion, stableAppRoot, unreadableReason } from "./releases.ts";
import { sandboxLabel } from "./sandbox.ts";
import { ownPipCopy } from "./talaria-pip.ts";
import { restoreMissingNpmPackage } from "./update-state.ts";

// A resident process can reach recovery even when a stopped package switch left no live folder.
restoreMissingNpmPackage(APP_ROOT);

const RESTART_CODE = 75;
/**
 * The server cannot start as configured (for example, the port is taken). On a first start the launcher gives up; after
 * the server has run, it keeps trying, since the port may still be closing or the address may come back.
 */
const CONFIG_ERROR_CODE = 78;
/** A release on trial failed its own checks: the launcher goes back to the release before. */
const TRIAL_FAILED_CODE = 79;
const launcher = process.env.PI_POCKET_LAUNCHER === "1" && typeof process.send === "function";

function parseArgs(argv: string[]) {
    const options = {
        host: process.env.PI_POCKET_HOST ?? "127.0.0.1",
        port: Number(process.env.PI_POCKET_PORT ?? 8787),
        socket: process.env.PI_POCKET_SOCKET as string | undefined,
        cwd: process.cwd(),
        data: dataDir(),
        rotateToken: false,
        sandbox: sandboxLabel(process.env.PI_TALARIA_SANDBOX),
        keepAliveSeconds: Number(process.env.PI_POCKET_KEEPALIVE_SECONDS?.trim() || 5),
    };
    let tcpFlag: string | undefined;

    for (let index = 0; index < argv.length; index++) {
        const arg = argv[index]!;

        const value = () => {
            const next = argv[++index];

            if (next === undefined) {
                throw new Error(`${arg} needs a value`);
            }

            return next;
        };

        if (arg === "--host") {
            options.host = value();
            tcpFlag = arg;
        } else if (arg === "--port" || arg === "-p") {
            options.port = Number(value());
            tcpFlag = arg;
        } else if (arg === "--socket") {
            options.socket = socketArgument(value());
        } else if (arg === "--cwd") {
            options.cwd = resolve(value());
        } else if (arg === "--data") {
            options.data = resolve(value());
        } else if (arg === "--sandbox") {
            const next = argv[index + 1];

            // An optional label: the next word, unless it is another option.
            options.sandbox =
                next !== undefined && !next.startsWith("-")
                    ? (sandboxLabel(argv[++index]) ?? "")
                    : (options.sandbox ?? "");
        } else if (arg === "--rotate-token") {
            options.rotateToken = true;
        } else if (arg === "--help" || arg === "-h") {
            console.log(
                "pi-pocket [--host 127.0.0.1] [--port 8787 | --socket PATH] [--cwd DIR] [--data DIR] [--rotate-token] [--sandbox [LABEL]]",
            );
            process.exit(0);
        } else {
            throw new Error(`Unknown argument: ${arg}`);
        }
    }

    if (
        !Number.isInteger(options.keepAliveSeconds) ||
        options.keepAliveSeconds < 1 ||
        options.keepAliveSeconds > 3600
    ) {
        throw new Error(
            "PI_POCKET_KEEPALIVE_SECONDS must be a whole number of seconds from 1 to 3600",
        );
    }

    options.socket = parseSocketPath(options.socket);

    if (options.socket !== undefined && tcpFlag !== undefined) {
        throw new Error(`--socket cannot be combined with ${tcpFlag}`);
    }

    if (options.socket === undefined && (!Number.isInteger(options.port) || options.port <= 0)) {
        throw new Error("--port must be a number");
    }

    return options;
}

const options = parseArgs(process.argv.slice(2));

process.env.PI_POCKET_DIR = options.data;
// The data folder holds the database, sign-in tokens, push keys, and uploads: only this user may open it, also when
// --data named a folder that already existed.
mkdirSync(options.data, { recursive: true, mode: 0o700 });
chmodSync(options.data, 0o700);

// A sandbox's projects and memory are its own copy's, whatever started it (`talaria-pip.ts`).
if (options.sandbox !== undefined) {
    ownPipCopy(options.data);
}

// Data a newer release changed past what this code reads (`data-version.ts`): opening it could misread or damage it.
// On trial, the launcher then goes back; otherwise a person must start a newer release or restore a database copy.
const DATA = { version: DATA_VERSION, readableFrom: READABLE_FROM };
const unreadable = unreadableReason(options.data, DATA);

if (unreadable !== undefined) {
    console.error(
        `This code cannot open the data in ${options.data}: ${unreadable}. Start a newer release, or put back a database copy from before (pi-pocket versions).`,
    );
    process.exit(process.env.PI_TALARIA_TRIAL === "1" ? TRIAL_FAILED_CODE : CONFIG_ERROR_CODE);
}

/** How long stopping may wait for running work to stop. What is still running then resumes in the next process. */
const STOP_LIMIT_MS = 10_000;

let app: PocketApp | undefined;

let stopWatching = () => {};

let stopping = false;
/** A stop asked for while starting, done once the start finishes. */
let stopWhenStarted: number | undefined;

const stop = async (code: number) => {
    if (app === undefined) {
        stopWhenStarted ??= code;

        return;
    }

    if (stopping) {
        return;
    }

    stopping = true;
    stopWatching();
    // Closing also removes the socket file (`--socket`): Node unlinks the path it listened on.
    server.close();
    server.closeAllConnections();

    try {
        // A tool or model stream that ignores its abort must not hold a restart (and the phone's only way in) forever.
        // The timer holds the process: if nothing else did, Node would end it before `process.exit` gave the code.
        const limit = new Promise<void>((resolve) => setTimeout(resolve, STOP_LIMIT_MS));

        await Promise.race([app.close(), limit]);
    } catch (error) {
        console.error("Close failed:", error);
    }

    process.exit(code);
};

// Signals before anything slow (loading the app, opening the database): Node's default for SIGUSR2 and SIGHUP ends
// the process mid-start.
process.on("SIGINT", () => void stop(0));
process.on("SIGTERM", () => void stop(0));
// The terminal closed.
process.on("SIGHUP", () => void stop(0));
process.on("SIGUSR2", () => void stop(RESTART_CODE));
process.on("unhandledRejection", (error) => console.error("Unhandled rejection:", error));

if (launcher) {
    // The launcher is gone (killed, or its terminal closed): stop instead of holding the port and the database.
    process.on("disconnect", () => void stop(0));
    process.on("message", (message: { type?: string; access?: AccessInfo }) => {
        if (message?.type === "access" && app !== undefined) {
            app.setReach(message.access);
        }
    });
}

/** Answers requests once the app is open; until then, a short "starting". */
let handle: ReturnType<typeof createHandler> | undefined;
const server = createServer((request, response) => {
    if (handle !== undefined) {
        return void handle(request, response);
    }

    response.writeHead(503, {
        "content-type": "text/plain; charset=utf-8",
        "retry-after": "2",
        "cache-control": "no-store",
    });
    response.end("Pi Pocket is starting…");
});

// The whole request must arrive within this: long enough for a 50 MB upload on a slow phone connection. Event streams
// and long polls are GET requests without a body, so their time on the connection does not count.
server.requestTimeout = 15 * 60_000;
server.headersTimeout = 60_000;
// How long an idle connection stays open for its next request: Node's 5 seconds by default. A reverse proxy
// that keeps idle connections longer can send a request on one as it closes here, and answers with a 502.
// The timeouts above count from a request's first byte, not from the idle time before it.
server.keepAliveTimeout = options.keepAliveSeconds * 1000;

// Take the port (or the socket) before opening the database: opening resumes interrupted work, which must not start in
// a process that then exits because it cannot serve.
try {
    if (options.socket !== undefined) {
        await prepareSocketPath(options.socket);
    }

    await new Promise<void>((resolve, reject) => {
        server.once("error", reject);

        const listening = () => {
            server.off("error", reject);
            resolve();
        };

        if (options.socket === undefined) {
            server.listen(options.port, options.host, listening);
        } else {
            server.listen(options.socket, listening);
        }
    });

    if (options.socket !== undefined) {
        claimSocket(options.socket);
    }
} catch (error) {
    const code = (error as NodeJS.ErrnoException).code;

    server.close();
    console.error(
        error instanceof SocketPathError
            ? error.message
            : options.socket !== undefined
              ? code === "EADDRINUSE"
                  ? `Socket ${options.socket} is already in use. Is Pi Pocket already running?`
                  : `Could not listen on ${options.socket}: ${(error as Error).message}`
              : code === "EADDRINUSE"
                ? `Port ${options.port} is already in use on ${options.host}. Is Pi Pocket already running? Pick another with --port.`
                : `Could not listen on ${options.host}:${options.port}: ${(error as Error).message}`,
    );
    process.exit(CONFIG_ERROR_CODE);
}

server.on("error", (error) => console.error("Server error:", error));

const [{ PocketApp: App }, { createHandler: makeHandler }, { watchTree }] = await Promise.all([
    import("./app.ts"),
    import("./http.ts"),
    import("./reload.ts"),
]);

// Point `releases/running` at this slot before any work resumes: prompts name the code by that link, and a run that
// resumes now reads it before its next prompt would move it. Without this, it named the release before until then.
if (options.sandbox === undefined) {
    stableAppRoot(APP_ROOT);
}

const opened = await App.open({
    dataDir: options.data,
    defaultCwd: options.cwd,
    supervised: process.env.PI_POCKET_SUPERVISED === "1" && options.sandbox === undefined,
    ...(options.sandbox === undefined ? {} : { sandbox: options.sandbox }),
    // For updates of Pi Pocket itself, which restart the server once the new version is in place.
    restart: () => void stop(RESTART_CODE),
});

app = opened;
// The data is at this code's version now: older releases are checked against it before a switch (`preflight`).
noteDataVersion(options.data, DATA, process.env.PI_TALARIA_RELEASE || undefined);

if (options.rotateToken) {
    opened.config.rotateOwnerToken();
    console.log("Rotated the owner token; old owner links no longer work.");
}

handle = makeHandler({
    app: opened,
    listen:
        options.socket === undefined
            ? { host: options.host, port: options.port }
            : { socket: options.socket },
    restart: () => void stop(RESTART_CODE),
});
stopWatching = (() => {
    const stops = [
        watchTree(
            join(APP_ROOT, "web"),
            (file) => !opened.reloadsPaused && opened.reloadClients(file),
        ),
    ];

    opened.loader.watch();

    return () => {
        for (const each of stops) {
            each();
        }
    };
})();

// A release on trial (a switch from the app) checks itself before it says it is ready: a problem here sends the launcher
// back to the release before (`failTrial` in releases.ts).
if (process.env.PI_TALARIA_TRIAL === "1") {
    const problems: string[] = [];

    if (!existsSync(join(APP_ROOT, "web", "index.html"))) {
        problems.push("web/index.html is missing");
    }

    for (const module of opened.loader.list()) {
        if (module.source === "built-in" && module.enabled && module.error !== undefined) {
            problems.push(`the built-in module ${module.file} did not load: ${module.error}`);
        }
    }

    if (problems.length > 0) {
        console.error(`This release failed its checks: ${problems.join("; ")}.`);
        await stop(TRIAL_FAILED_CODE);
    }
}

const token = encodeURIComponent(opened.config.ownerToken);

if (launcher) {
    process.send?.({
        type: "ready",
        ...(options.socket === undefined
            ? { host: options.host, port: options.port }
            : { socket: options.socket }),
        loginPath: `/login?token=${token}`,
    });
} else if (options.socket !== undefined) {
    console.log(`\nPi Pocket is running on the Unix socket ${options.socket}.`);
    console.log(`  data:     ${options.data}`);
    console.log(`  sessions: new sessions start in ${options.cwd}`);
    console.log(
        "  Open this path once per browser at your reverse proxy's address to sign in as the owner (keep it private):",
    );
    console.log(`    /login?token=${token}`);
    console.log("  Other devices: open the app's menu and use “Sign in another device”.\n");
} else {
    const hosts = new Set<string>([
        options.host === "0.0.0.0" || options.host === "::" ? "127.0.0.1" : options.host,
    ]);

    if (options.host === "0.0.0.0" || options.host === "::") {
        for (const list of Object.values(networkInterfaces())) {
            for (const net of list ?? []) {
                if (net.family === "IPv4" && !net.internal) {
                    hosts.add(net.address);
                }
            }
        }
    }

    console.log("\nPi Pocket is running.");
    console.log(`  data:     ${options.data}`);
    console.log(`  sessions: new sessions start in ${options.cwd}`);
    console.log(
        "  Open one of these once per browser to sign in as the owner (keep them private):",
    );

    for (const host of hosts) {
        console.log(`    http://${host}:${options.port}/login?token=${token}`);
    }

    console.log("  Other devices: open the app's menu and use “Sign in another device”.\n");
}

if (stopWhenStarted !== undefined) {
    void stop(stopWhenStarted);
}
