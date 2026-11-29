# Changing Pi Pocket's code while it runs

People often change Pi Pocket from inside itself. You can run on the server that you change, and so can all the other people who use it. [AGENTS.md](../AGENTS.md) gives the rules in short; this page gives all of them.

Change a git checkout only. In a copy installed with npm (in a `node_modules` folder), the next update with npm replaces each edit, and the folder often belongs to another user. An update from the app (App menu → Update Pi Pocket) of a global npm install also swaps the whole package folder, so it removes edits there too.

Before you start, read [map.md](map.md) to find the code that you need, and the part of [architecture.md](architecture.md) about it. Say what you will change. Then wait for a yes, unless the person asked for exactly that change.

## When a change takes effect

| You save                             | What happens                                                                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| A file in `web/`                     | Each open browser loads again, at once. A syntax error makes the app blank for everyone, you too.                                           |
| A module in `src/server/extensions/` | The server installs it again about 300 ms later. If it does not load, the previous version continues to run, and the app reports the error. |
| Any other file in `src/server/`      | Nothing, until the server restarts.                                                                                                         |
| `docs/`, `test/`                     | Nothing runs it, except `npm test`.                                                                                                         |

So a change to an extension module and to other server code goes live in two parts. The module goes live at once, on the server as it started. A module that calls something that the rest of the change adds (a new member of the host, a new function in `src/server/`) breaks until the restart. Make it check that the new part is there, and do as before when it is not ([extensions/host.md](extensions/host.md)).

## After each save

- **`web/*.js`:** run `node --check web/<file>.js` at once, before anything else. If the app went blank, this tells why. Check the change in a browser (below). There are tests for a few of the web app's risks (`test/*-ui.test.ts`), not for most of it.
- **An extension module:** watch for the reload notice, or its error, in the app.
- **Other server code:** run `npm run check`.
- **A page in `docs/`:** a new page needs a row in `docs-site/src/sidebar.mjs`, or the docs build fails. To check the links, anchors, and the reference, run `cd docs-site && npm ci && npm run check` (the site's own packages, never at the root). The root `npm run check` also checks that the reference and `types/pocket.d.ts` agree.

Then, before you say that the change is done:

```sh
npm run format   # Prettier and ESLint's fixes
npm run lint
npm run check    # TypeScript
npm test         # every test; the browser tests need Chromium
```

`npm test` takes a few minutes. While you work, run the tests of the part that you changed (`node --test test/<name>.test.ts`). Run all of them before you say that the change is done, or before you ask for a restart. If you do not run a check, say which.

Keep [map.md](map.md), [architecture.md](architecture.md), and [features.md](features.md) true. When a change moves code, adds a dependency between parts, or changes what people see, update them in the same change.

## Check it on a copy

Never try a change on the server that people use, and never with their data. There are two ways:

- **A test.** `test/helpers.ts` opens the app on a temporary data folder with a scripted model (`openApp`, `newSession`, `say`, `until`). Most features have a test in `test/` that you can copy. `test/mobile-ui.test.ts` drives the whole web app in Chromium at the size of a phone.
- **A copy that you can open.** `test/serve.ts` runs the code of this folder on a temporary data folder. Its scripted model answers "echo: …", and costs nothing. It prints sign-in links for an owner and a guest. Web files and extension modules load again in it when you save them. Restart it after any other server change.

The copy runs until you stop it. So start it in the background from a tool call, or the call waits forever:

```sh
nohup node test/serve.ts > /tmp/pocket-copy.log 2>&1 &
sleep 5; cat /tmp/pocket-copy.log   # the sign-in links, and the kill that stops it
```

Open a link with the browser tool, also at the `mobile` viewport, because most people use a phone. Read its console for errors.

Stop the copy with the `kill <id>` that it printed. This also deletes its data; `kill -9` would leave the data in the temporary folder. Use that id, not `$!`: after `cd somewhere && node … &`, `$!` is the shell's id, not the copy's.

The copy listens on `127.0.0.2:8899`. Browsers keep cookies for each host, not for each port: a sign-in to a copy on `127.0.0.1` or `localhost` would sign the same browser out of the real server. macOS answers only on `127.0.0.1`. There, run `node test/serve.ts 8899 127.0.0.1`, and open the real server as `localhost` at the same time.

## Restarting

Server changes outside `extensions/` need a restart. Only the owner can restart, from App menu → **Restart server** (the app menu opens from your name at the sidebar's foot; the top bar's ⋯ is the session menu). This menu item shows when Pi Pocket runs under its launcher, as `pi-pocket` does.

- **Never restart while your own tool call runs**, and never on your own. Finish the edit, run `npm run check` and `npm test`, and then ask the person to restart.
- Work that runs continues after a restart. A tool call that the restart stopped, and that is not safe to repeat, comes back to the model as interrupted.
- A server that does not start stops Pi Pocket for everyone, and you cannot correct it from the app. The launcher tries again and again, more slowly each time, and prints the error in its terminal. A correction of the file is enough: the next try uses it. While an update from the app is under way, the launcher goes back to the version before instead.
- A release slot is made from a commit: changes that are not committed are not in it. Commit them first.

## Releases

pi-talaria can run from release slots instead of from a checkout. A slot is one commit's files and packages in the data folder (`releases/slots/<id>/`), and its source files are read-only. `releases/current.json` names the slot that the launcher runs, and the link `releases/running` the one this server runs (the path prompts give); `bin/pi-pocket.js` starts that slot's launcher, whatever folder it is started from. Then an edit to a checkout changes nothing that runs, until a new slot is installed from a commit and made current (`src/server/releases.ts`).

```sh
pi-pocket versions                     # the slots, which one runs, and the ledger of changes
pi-pocket release install --switch     # install this checkout's HEAD as a slot, make it current, restart the server
pi-pocket rollback [ID]                # go back to the previous slot (or ID), restart the server
```

The app updates itself the same way (`src/server/release-manager.ts`, owner routes under `/api/releases`). It fetches the release source (`releases/source.json`: the first checkout's `origin`, branch `main`) into its own bare clone (`releases/repo.git`), installs the newest commit as a slot, copies the database (`releases/snapshots/`), and switches to the slot **on trial** (`releases/trial.json`). The launcher then goes back to the slot before when the new one does not get ready within 3 minutes, fails its own checks (a built-in module that does not load, a missing `web/index.html`), or stops twice in its first 10 minutes. When the new version changed the database's schema, the copy goes back too. A rollback from the app is a switch on trial as well.

Add `--data DIR` when the data folder is not the default. When pi-talaria runs from a slot, its code folder is read-only: change pi-talaria in a git checkout or worktree of its repository, and check the change there. `PI_TALARIA_NO_SLOT=1` runs a checkout's own launcher and server even when the data folder has slots.

## Data versions

Each release declares the data it writes in `src/server/data-version.ts`: `DATA_VERSION`, and `READABLE_FROM`, the oldest data version whose code can still read it. A server notes its declaration in `data-version.json` in the data folder when it starts, moving it forward only, and refuses to start on data whose `READABLE_FROM` is past its own `DATA_VERSION`. Before a switch, `preflight` (`src/server/releases.ts`) checks that the release's code reads the data as it is: `pi-pocket rollback` and `release install --switch` refuse one that does not (unless `--force`), the app greys out its Go back, and `pi-pocket versions` says why. A failed trial that moved the data past the release before puts the database copy and its data version back.

Change stored data in two releases (AGENTS.md): an **expand** adds the new shape beside the old and raises `DATA_VERSION`, so older releases still read the data; a later **contract** drops the old shape, raises `DATA_VERSION`, and sets `READABLE_FROM` to the expand's version. Going back past a contract then needs a database copy from before it.

## Sandbox

`node src/server/main.ts --sandbox [LABEL] --data COPY` (or `PI_TALARIA_SANDBOX=LABEL`) runs a dev instance on a copy of the data, such as a database snapshot. A sandbox must not act for the real server: schedules, triggers (PR watches, repository watches, webhooks) and Relay are off whatever the copied settings say, push notifications are off, releases cannot be changed from it, and the run, compaction, or queued message that the copy caught under way is stopped before anything runs. So is the copy's durable work that would send a session a message by itself (a subagent's or PiP's report, a linked-session stall watch, a background command's watch, a resend); only schedules and watches wait, with their modules off. The runs it stops are not reported as ended (`run.ended`), so a lead does not hear that its linked session stopped and send the work again: in a sandbox, a session runs only when someone sends it a message. Background commands that the copy lists belong to the real server: the sandbox counts a process as a task's only by its own marker, so it never signals them. The app shows a DEV band at the top (`src/server/sandbox.ts`).

## Dev instances

Pi's `dev_instance` tool runs pi-talaria from a session's checkout or worktree as a sandbox beside the real server (`src/server/dev-instances.ts`). Each dev instance:

- gets a copy of the real data in `dev/<id>/data`: the database through `VACUUM INTO`, and the rest of the folder except releases, worktrees, locks, background commands' files, and Pi's own folder (sign-ins stay shared, so a refreshed sign-in does not end the real one);
- gets a copy of the real pip folder (`~/pip`: projects and memory) in `dev/<id>/data/pip`, as `PI_TALARIA_PIP_DIR`, with the real folder as `PI_TALARIA_PIP_FROM`: a project folder or working folder that the copied data names in the real pip folder is read as the copy's (`talaria-pip.ts`), so Project settings' Save, memory files, and new projects there never change the real ones (a sandbox started by an older server, which did not copy it, makes the copy itself at start: `ownPipCopy` in `main.ts`);
- listens on its own Unix socket, and where Tailscale runs, is served at `https://<machine>:10443/` (then 10444, 10445; `PI_TALARIA_DEV_PORTS` changes them, `PI_TALARIA_DEV_EXPOSE=0` turns serving off);
- gets packages linked from the real server's code or current release when the lock file is the same, else `npm ci`;
- writes its log to `dev/<id>/server.log` (`dev_instance` action `logs`).

At most three run at once. A restart keeps the copy, so what was tried there stays; `fresh` copies the real data again. They stop with the real server, and the Versions sheet lists them with Restart and Stop.

## Undo a change that breaks it

- **A blank app** (a syntax error in `web/`): the server is good, and your work continues. Correct the file; each browser loads again.
- **An extension that does not load:** the previous version still runs. Correct the file, or turn off the module in App menu → Extensions.
- **A release that does not work:** `pi-pocket rollback` goes back to the previous slot.
- **A server that does not start:** a person at the machine corrects the file, or puts it back with `git checkout -- <file>`. Look at `git diff` first: it can have other work in it. The launcher uses the file when it tries again.

Work in small steps, and check each step. Then the step to undo is small.

## Rules that are easy to break

The full list is in [map.md](map.md#rules-that-are-easy-to-break). These cost the most:

- **Stored data is forever.** Pi Pocket reads back the document kinds in `src/server/docs.ts`, the entry kinds and message markers in `src/server/entry-format.ts`, and the fields of `config.json` from what it stored. Never rename them, and never change what they mean: add new ones beside them. An older Pi Pocket can read a newer `config.json`, so a new field must be one that it can ignore.
- **Only erasable TypeScript** in `src/`: no `enum`, no `namespace`, and no parameter properties. Imports end in `.ts`. Node runs the code as it is.
- **The web app has no build.** It is plain ES modules with Preact and htm. Lay out the markup by hand ([AGENTS.md](../AGENTS.md) tells how). In htm, a line break is not a space.
- **Phones first.** Controls must be big enough for a thumb (about 40 px), nothing can be wider than the screen, and back closes what opened last (`useBack`, [map.md](map.md#adding-things)). Check at 390 × 844.
