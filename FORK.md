# pi-talaria: changes against upstream

pi-talaria ([pd90506/pi-talaria](https://github.com/pd90506/pi-talaria)) is a fork of Pi Pocket ([TannerMidd/pi-pocket](https://github.com/TannerMidd/pi-pocket)). This file lists every change that the fork makes against upstream, how to keep the Pi packages upgradable, and how to take features from upstream. [AGENTS.md](AGENTS.md#this-fork-pi-talaria) has the rules for new changes. Each new fork PR must add or update its entry here.

## The fork point

- **Fork point:** `8892071f` ("Merge pull request #385 from TannerMidd/docs/main-readme-refresh", 2026-11-22). It is `git merge-base upstream/main main`.
- **Upstream since then:** not merged; see [Taking features from upstream pi-pocket](#taking-features-from-upstream-pi-pocket).
- **Fork PRs:** 47 PRs on `main` (#1 to #50; #3, #44, and #49 were closed without a merge). Upstream had no new commits when this file was written (2026-11-28).
- **Size:** about 320 files changed, +17,600 and −41,700 lines. Most of the removed lines are features that a single-user install does not need (see [Removed features](#removed-features)).
- **Names that stay upstream's:** the package is still `pi-pocket` (`package.json`, version 0.30.1, with upstream's `repository` and `homepage`), the command is `pi-pocket`, and the environment variables are `PI_POCKET_*`. Only new settings use `PI_TALARIA_*`. Keep it so: a rename touches every file and makes each sync a conflict.
- **Data folder:** the code default is still `~/.pi-pocket`, or `PI_POCKET_DIR` (`src/server/config.ts`, `src/launcher/data-dir.ts`). This install runs with `--data ~/.pi-talaria` from its systemd unit, with `PI_CODING_AGENT_DIR=~/.pi-talaria/agent`. The docs say `~/.pi-pocket` for the default; read it as "the data folder".
- **Stored data:** `DATA_VERSION` and `READABLE_FROM` are 2 (`src/server/data-version.ts`, from #30), raised by the Pi 1.8.0 upgrade: Pi Durable 1.8.0 migrates `pocket.sqlite` to schema 3, which older releases cannot open. The only document kind removed is `pocket.memory` (#20); the fork added no document kind to `src/server/docs.ts`. Its own documents use module names (`x.talaria-projects.projects`).
- **Extension API level:** `POCKET_API` is still 2. The new `pocket` members (#8, #15, #37, #46, #47, #50) are experimental, marked "0.31.0" in [api-versions.md](docs/extensions/reference/api-versions.md).

## How to read an entry

- **What / Why:** the change and the reason for it.
- **Files:** the main files. Tests and docs are left out.
- **Kind:** _Core_ (`src/server/` outside `extensions/`, `web/`, `types/`), _Extension_ (a module in `src/server/extensions/`), or _Removal_. The rule is the one from [core-or-extension.md](docs/extensions/policies/core-or-extension.md).
- **Sync:** what to watch for when upstream changes the same place.
- **Upstream:** _yes_ (general, can go upstream as it is or with small changes), _maybe_ (needs a rename or a split first), or _no_ (fork only).

## Access

### #1 Tailscale login as the owner (`56269a67`)

- **What:** with `PI_TALARIA_TAILSCALE_LOGIN` set, a request with no cookie or token whose `Tailscale-User-Login` header (set by `tailscale serve`) matches it is the owner.
- **Why:** sign in from the owner's own tailnet devices with no token.
- **Files:** `src/server/auth.ts`.
- **Kind:** Core, C1 (who may do what).
- **Sync:** small; conflicts only when upstream changes `Auth.user()`.
- **Upstream:** maybe, as an opt-in with a `PI_POCKET_*` name. It is safe only behind a `--socket` that only `tailscale serve` reaches.

## Projects (PiP, coordinators, threads)

The Projects feature is the fork's main addition. The workflow is the built-in module `talaria-projects` (C6, C13). The mechanisms it needs went into core as small extension points on `host` and `pocket` (C5, C7). Its `index.js` and `style.css` are the browser part.

### #2 Projects skeleton (`14ae8063`)

- **What:** the `talaria-projects` module: projects in `~/pip/projects/<id>/` (`project.json`, `AGENTS.md`, `memory/`; `PI_TALARIA_PIP_DIR` moves `~/pip`), one coordinator session each, the `project_thread` tool, PiP's `projects` tool, and the Projects page. Agent Teams is on by default.
- **Why:** one long-running coordinator per goal, with threads that do the work, after Claude Code Projects.
- **Files:** `src/server/extensions/talaria-projects.ts` (+ `talaria-projects/`), `host.ts`, `http/extension-routes.ts` (`linkedFrom` in `request.sessions()`), `pip.ts`, `reload.ts`, `app.ts`.
- **Kind:** Extension, C6 and C13; the small core parts are C5.
- **Sync:** `reload.ts` (module order), `pip.ts` (`PIP_ONLY_EXTENSIONS`).
- **Upstream:** the module, no (fork workflow). `linkedFrom` in `request.sessions()`, yes.

### #4 Read-only coordinator, checked quotes, reading threads (`c04ea998`)

- **What:** the coordinator cannot run `bash`, `write`, `edit`, `subagent`, `background`, `team`, `codemode`. Messages between coordinator and threads carry the person's words as `<cited author="user">`, checked against what the person typed. `project_thread read` and `coordinator`.
- **Why:** the coordinator organizes and threads work; another agent's words must never pass for the person's.
- **Files:** `talaria-projects.ts`; core `session-messages.ts` (new), `host.ts` (`host.linkedFromOf`, `host.messagesOf`), `linked-sessions.ts` (`read`, `lead` and `started` in `list`).
- **Kind:** Extension for the rules (C6); Core for the new `host` members (C5, C7).
- **Sync:** `linked-sessions.ts` is a hot spot.
- **Upstream:** yes for `linkedSessions.read` and `host.messagesOf` (general for any team workflow).

### #5 Thread states and batched reports (`1a7021ab`)

- **What:** thread states (waiting, failed, working, review, idle, resolved), `project_thread status`, threads grouped by state. Core `linkedSessions.batchReports` holds run-end reports for a lead that is not working, so reports that end close together arrive at once (`PI_TALARIA_REPORT_BATCH_MS`, 15 s for coordinators).
- **Why:** the person sees what waits on them first; fewer coordinator turns.
- **Files:** `talaria-projects.ts` (+ browser part), `host.ts`, `linked-sessions.ts`, `http/extension-routes.ts` (`busy`, `failed` in web sessions).
- **Kind:** Extension (C6) plus a core extension point (C7).
- **Sync:** `linked-sessions.ts`.
- **Upstream:** yes for `batchReports` and `busy`/`failed` in `request.sessions()`.

### #6 Hand a topic from PiP to a project (`a797df08`)

- **What:** PiP's `projects` tool gets `handoff` and `ask`. The app copies the person's newest PiP messages word for word into one `<pip-handoff>` message. `project_thread pip` reads PiP's side.
- **Why:** move a topic into a project without losing context.
- **Files:** `talaria-projects.ts` (+ browser part), `pip.ts`, `host.ts`, `session-messages.ts`, `entry-presentation.ts` (folds the handoff to one line).
- **Kind:** Extension (C6); the PiP fence rule is Core (C4).
- **Sync:** `pip.ts`.
- **Upstream:** no.

### #7 Two-level memory files and history search (`4e51dfb8`)

- **What:** `memory_files` (the person's in `~/pip/home/memory/`, each project's in its `memory/`), a `MEMORY.md` index in every prompt, and `search_history` (full-text search over past sessions).
- **Why:** memory as in Claude Projects; it replaced upstream's lesson memory (#20).
- **Files:** `src/server/talaria-memory.ts` (new), `talaria-projects.ts`, `pip.ts`, `pip-compact.ts`, `commands.ts`, `inbox.ts`.
- **Kind:** Extension for the tools (C6); `talaria-memory.ts` is a helper the module imports (it breaks C14).
- **Sync:** `pip.ts`, `pip-compact.ts`, `commands.ts`.
- **Upstream:** maybe, as a drop-in. It needs `talaria-memory.ts` behind `host` first (C14).

### #8 Projects UI (`7f185c91`)

- **What:** `pocket.sidebar({ id, title, component })` (a module's section at the top of the session list), the project panel, project chips and a "Project sessions" filter, the lead's title in a thread's head, PiP as a Board by default, and session cards under PiP's answers (`web/session-cards.js`, new). `pocket.pip.open()`.
- **Why:** see projects and their threads at a glance.
- **Files:** `talaria-projects/index.js`, `types/pocket.d.ts`, `web/extension-ui.js`, `web/session-cards.js`, `web/sessions.js`, `web/pip.js`, `web/transcript.js`, `web/theme.js`, `web/sheets/appearance.js`.
- **Kind:** Extension (C6) on new core points (C5, C7).
- **Sync:** `web/extension-ui.js`, `web/sessions.js`, `types/pocket.d.ts`.
- **Upstream:** yes for `pocket.sidebar`.

### #9 Handoff scenario tests (`eaa0e4fb`)

- **What / Why:** fixed tests for PiP handoffs (`test/talaria-handoff-scenarios.test.ts`).
- **Kind:** tests only. **Sync:** none. **Upstream:** no.

### #11 Threads can start Agent Teams helpers (`d6f30b7e`)

- **What:** `linkedSessions.start` takes `thread: true` (`SessionMeta.thread`); a thread may lead helpers. A session's spend limit covers every session linked under it, at any depth (`chainOf()`).
- **Why:** a thread can split its own task.
- **Files:** `linked-sessions.ts` (`#mayLead()`), `spend.ts`, `host.ts`, `docs.ts` (an optional field), `app.ts`, `talaria-projects.ts`.
- **Kind:** Core, C1 and C3 (who may start sessions, spend); the use is in the extension.
- **Sync:** `linked-sessions.ts`, `spend.ts`.
- **Upstream:** maybe (nested teams under one budget is general; `thread` needs a general name).

### #15 Threads in a side dock (`4caf0aa9`)

- **What:** the side dock with tabs (`web/side-dock.js`, new): Threads, Files, Changes, Browser. A thread opens in a frame of the app (`/s/<id>?frame=thread`, `web/frame.js`, new). `PanelSpec.tab()`, `pocket.archiveConversation()`.
- **Why:** open a thread beside its coordinator, as Claude's projects do.
- **Files:** `web/side-dock.js`, `web/frame.js`, `web/app.js`, `web/extension-ui.js`, `web/files-panel.js`, `web/browser-panel.js`, `web/composer.js`, `types/pocket.d.ts`, `talaria-projects/index.js`.
- **Kind:** Core (C5, layout every panel shares) plus the extension's tab.
- **Sync:** `web/app.js` layout is a hot spot.
- **Upstream:** yes for `PanelSpec.tab()` and `archiveConversation`; maybe for the dock.

### #38 Versions → Develop (`f2a75c55`)

- **What:** a "Develop pi-talaria" project, made once, on the owner's GitHub copy (the release source, or a fork made with `gh repo fork`); the coordinator's `project_repo` tool.
- **Why:** develop pi-talaria from inside itself.
- **Files:** `src/server/talaria-develop.ts` (new), `talaria-projects.ts`, `web/sheets/versions.js`.
- **Kind:** Extension (C6); `talaria-develop.ts` is a helper module.
- **Sync:** none outside fork files.
- **Upstream:** no.

### #39 A git worktree for each thread (`ed42e226`)

- **What:** a thread in a git folder works in its own worktree and branch (`pocket/<title>-<id>`, under `<data>/worktrees/`); resolve removes them only when the branch is merged. `"worktrees": false` in `project.json` turns it off.
- **Why:** threads that change code at the same time overwrote each other.
- **Files:** `talaria-projects.ts`, `host.ts` (`worktree` on `linkedSessions.start`, `tidy` on `archive`), `linked-sessions.ts`, `worktrees.ts`.
- **Kind:** Core extension point (C5, reuses session worktrees) plus the extension.
- **Sync:** `worktrees.ts`, `linked-sessions.ts`.
- **Upstream:** yes for `worktree` and `tidy` on linked sessions.

### #40 A thread's state follows its PR (`bbbbcfa7`)

- **What:** a thread that watches its PR shows pr-open with its checks; a merge resolves it; a close shows pr-closed. `Watches.onEnded` is a new in-process listener.
- **Why:** the person sees PR state without opening each thread.
- **Files:** `talaria-projects.ts` (+ browser part), `watches.ts`, `host.ts`.
- **Kind:** Extension (C6) on a small core point (C7).
- **Sync:** `watches.ts`.
- **Upstream:** yes for `Watches.onEnded` on `host.watches`.

### #41 Per-project models (`fac57157`)

- **What:** Project settings: the coordinator's model and thinking level, and the default for new threads (`models` in `project.json`); `project_thread start` takes `model` and `thinking`. `host.configureSession`, `availableModels`, and `ownerModel` (owner-chosen models skip the subagent list).
- **Why:** run the coordinator and threads on different models.
- **Files:** `src/server/talaria-project-models.ts` (new), `talaria-projects.ts` (+ browser part), `app.ts`, `commands.ts`, `extension-request.ts`, `host.ts`, `http/extension-routes.ts`, `linked-sessions.ts`.
- **Kind:** Core, C3 (model choice); the settings are in the extension.
- **Sync:** `linked-sessions.ts`, `commands.ts`. `ownerModel` changes the "only people choose models" rule: review it on each sync.
- **Upstream:** maybe (`configureSession` is general; `ownerModel` needs upstream's view on C3).

### #42 Open in full view as an icon (`249aa485`)

- **What / Why:** the thread head's Open in full view is an icon beside Done.
- **Files:** `talaria-projects/index.js`, `talaria-projects/style.css`.
- **Kind:** Extension, C6. **Sync:** none. **Upstream:** no.

### #43 Project settings redesign; the app's own select chevron (`ceeb3c91`)

- **What:** a section per role in Project settings. Every single-line `select` draws the app's chevron, 12px in.
- **Why:** the browser's own arrow sat on the border.
- **Files:** `talaria-projects/index.js`, `talaria-projects/style.css`, `web/style.css`.
- **Kind:** Extension (C6) plus a core CSS fix.
- **Sync:** `web/style.css` (the `select` rule).
- **Upstream:** yes for the `select` chevron.

### #46 Linked sessions where they happen (`a78b1e95`)

- **What:** a `project_thread` or `team` call that starts or messages a session shows as a card with a live status pill; the top bar has one list of linked sessions (the "Linked session: …" rows above the transcript are gone). `pocket.sessionStatus({ id, status(session) })` and `session(args, result)` on `pocket.toolCall`.
- **Why:** see links in their place, as in Claude Code Projects.
- **Files:** `web/linked-sessions.js`, `web/transcript.js`, `web/turns.js`, `web/extension-ui.js`, `web/sheets.js`, `web/app.js`, `types/pocket.d.ts`, `agent-teams.js`, `talaria-projects/index.js`, `docs-site/src/reference-check.mjs`.
- **Kind:** Core extension points (C5, C7) with both modules as users (C15).
- **Sync:** `web/transcript.js`, `web/turns.js`.
- **Upstream:** yes for `pocket.sessionStatus` and `toolCall.session`.

### #47 Back goes to the page before (`b9c7c8bd`)

- **What:** a framed thread writes no history; the Threads panel's thread is a back step; the top bar's back follows history. `pocket.useBack(open, close)`.
- **Why:** Safari's swipe back went to the session list.
- **Files:** `web/back.js`, `web/app.js`, `web/extension-ui.js`, `types/pocket.d.ts`, `talaria-projects/index.js`.
- **Kind:** Core (C5) plus the extension's use.
- **Sync:** `web/back.js` is upstream's; check its tests on each sync.
- **Upstream:** yes for `pocket.useBack` and the framed-history fix.

### #50 A thread's card opens it in the Threads panel (`42425413`)

- **What:** in a coordinator, a thread's card (**Open**, or its head) opens the thread in the Threads panel, not in full view; on a phone, back from it goes to the coordinator. `open(session)` on `pocket.sessionStatus` lets a module open a session in a place of its own.
- **Why:** the coordinator stays in view while a thread is read.
- **Files:** `web/linked-sessions.js`, `web/transcript.js`, `web/extension-ui.js`, `web/style.css`, `types/pocket.d.ts`, `talaria-projects/index.js`, `docs/extensions/reference/pocket.md`, `docs/extensions/tool-calls.md`, `docs/extensions/browser-modules.md`.
- **Kind:** Core extension point (C7) with Projects as its user (C15).
- **Sync:** `web/transcript.js`, `web/linked-sessions.js`.
- **Upstream:** yes for `sessionStatus.open`, with #46.

### Prompt cache: project state as turn notes (`af84201f`, #53)

- **What:** the `talaria-project` prompt section holds only rules that do not change. The coordinator's open threads and the project's memory index come as a turn note (`talaria-project`): the whole state on the first message and after a compaction that left no such note, then a note only when something changed (what changed, the whole thread list, and the new index when it changed). Threads get the project index the same way. Core: a `Turn` gets `previousNotes` (the annotator's notes in the active context), `snapshot`, and `context`; a note may be 32,000 characters.
- **Why:** a change to the thread list or the index changed the system prompt, and the provider rewrote the cache of the whole conversation: the coordinator's cache hit was about 51%.
- **Files:** `talaria-projects.ts`; core `turn-notes.ts`, `types/pocket.d.ts`, `docs/extensions/turn-notes.md`, `docs/extensions/reference/host.md`.
- **Kind:** Extension (C6) for the notes; Core extension point (C7) for `previousNotes` and `snapshot` in `Turn`, with Projects as its user (C15).
- **Sync:** `turn-notes.ts`.
- **Upstream:** yes for `previousNotes`, `snapshot`, and `context` in `Turn` (general: any annotator that notes only changes); needs nothing more.

### #52 The Threads panel as Claude's (PR #52)

- **What:** the Threads tab of the side dock gets a search box, a filter (all, open, waiting on you), and a **Project memory** button (a sheet); threads in groups that fold (Waiting on you, Working, Idle, Resolved, faded), each row a state mark in its status pill's color, the title, a short time, the note or the start of its newest answer, and its PR number. The project's summary line is no longer in the panel. The `projects` route gives each thread `preview` and `pr`.
- **Why:** the owner found the old list hard to read and the cut-off summary unclear.
- **Files:** `talaria-projects.ts` (the route's `preview` and `pr`), `talaria-projects/index.js`, `talaria-projects/style.css`, `test/talaria-projects-ui.test.ts`, `docs/features.md`, `docs/map.md`.
- **Kind:** Extension (C6). No core change.
- **Sync:** none.
- **Upstream:** no.

### Notes for Pi hidden in the transcript (PR #54)

- **What:** the transcript hides turn notes (`pocket.turn-note` entries, from any extension) by default. Appearance → **Show notes for Pi** (`showTurnNotes`, per browser, off) shows them as before. Only the browser's drawing changes: the stored entry, the projection, and what the model reads stay the same, so the prompt cache is not touched.
- **Why:** the owner saw the `talaria-project` notes (#53) as grey text in the coordinator and does not want them: they are for the agent.
- **Files:** `web/transcript.js` (`TurnNoteEntry`, `rowDeps`), `web/theme.js`, `web/sheets/appearance.js`, `test/turn-notes-ui.test.ts`, `docs/features.md`, `docs/extensions/turn-notes.md`, `docs/extensions/reference/host.md`.
- **Kind:** Core, C5: the transcript draws a core entry kind, and the rule must be the same for the notes of every extension. Not a setting for one workflow (C8): it covers all turn notes.
- **Sync:** `web/transcript.js`, `web/theme.js`, `web/sheets/appearance.js`, upstream's turn notes docs.
- **Upstream:** yes: turn notes are model input by definition ("Write it for the model"), so hiding them by default suits upstream too; needs nothing more.

### Projects as Claude Projects runs them: cache, helpers, citing, memory, routing (this PR)

Measured on the owner's Develop pi-talaria project (2026-11-29): the coordinator's cache hit was 54% before #53 and 93% after it, but the status line showed the whole conversation's 60%; every release rewrote every session's cache (the slot's path in the prompt); threads used no subagent in 35 threads and were compacted 21 times; 5 briefs were rewritten because a quote was off by a space; and many threads did one small step each.

- **What:**
    - The status line's cache rate reads the newest 20 answers; its detail gives the whole conversation's too (`projection.ts`, `web/composer.js`).
    - Prompts name the running code by the link `releases/running` (`stableAppRoot`, `stablePath` in `releases.ts`; `prompt.ts`, `artifacts.ts`), not the slot's path, which changes each release. The server points the link at its slot when it starts (`main.ts`), not only when a prompt is built: until the next prompt, it named the release before.
    - The person's own memory index comes in the project's turn note, out of the system prompt.
    - A thread is offered `subagent` from its first request (`modelTools.add`), and its rules say what to hand to one (reading across files, logs, research, reviews) and to take back only the conclusion.
    - `project_thread` takes `cite` (1 to 5): the person's newest messages, copied whole with their attachments' paths, in place of retyped quotes. Quotes match without spaces and character width (NFKC). Briefs and follow-ups carry only what the thread does not have.
    - A thread's run that only the person drove sends no report to its lead; its lead hears it instead, with each message the person types in the thread, as `<thread-activity>` (`#hear` in `linked-sessions.ts`), and its transcript hides the quiet turns after them (`withoutHeard` in `web/turns.js`).
    - Memory rules as Claude Projects keeps them: what to save, what not (what git and PRs hold), kept true, the person's rules in one file of their own; an index line holds 300 characters at most (`talaria-memory.ts`).
    - Routing: follow-ups, checks, merges, and chores go to the thread whose work they serve, research and its fix are one thread, and fewer threads are better. A thread whose merged worktree was removed gets a new worktree and branch with its lead's next message (`rebranch` in its session meta), so reusing it is safe.
- **Why:** the owner's six problems with self-development: low cache hits, threads' context filling up, threads not using helpers, redundant messages, weak memory, threads split too fine.
- **Files:** `talaria-projects.ts`, `talaria-memory.ts`, `linked-sessions.ts`, `docs.ts` (`rebranch`, optional), `releases.ts`, `prompt.ts`, `artifacts.ts`, `projection.ts`, `web/composer.js`.
- **Kind:** Extension (C6) for the rules, notes, `cite`, and the thread's tools. Core (C5) for the status line and the stable code path, which every session has. Core (C7) for the report and `rebranch` mechanisms in linked sessions, with Projects as their user (C15). No data version change: `rebranch` is an optional field older releases ignore.
- **Sync:** `linked-sessions.ts` (`watch`, `#tidy`, `send`), `prompt.ts` (`docs`), `projection.ts` (`projectStats`).
- **Upstream:** yes for the stable code path and the status line's recent rate; maybe for the report rule (it keys on `thread`).

### Decision cards, checklists, and thread titles, as Claude Projects has them (this PR)

- **What:** the `decision` tool (a card that does not wait: one question, 2 to 4 options with what each does, a recommended one and why; the choice comes back as a `[via decision card]` message; `decision close` takes a card down), `ask` off in a coordinator; `project_thread checklist` (a thread's progress, shown on its row and above its conversation in the Threads panel) and `project_thread title` (rename a thread), with Claude's rules for titles and checklists in the prompts.
- **Why:** a gap list against Claude Projects (2026-11-29): `ask` held a coordinator for hours, with every thread report waiting behind it; threads had no visible progress; titles had no rules and could not change.
- **Files:** `src/server/extensions/ask.ts`, `plan.ts`, `reload.ts` (`decision` in the built-in tools), `talaria-projects.ts` (+ `index.js`, `style.css`), `docs/features.md`, `docs/map.md`, tests `decision.test.ts`, `talaria-projects.test.ts`, `talaria-projects-ui.test.ts`.
- **Kind:** Extension, C6: the decision card uses `host.ask` from a background task of its own and `host.inbox`; the checklist and titles are in the Projects module (titles written to core's `SessionsDoc`, as a rename by the person would). No data version change: new document kinds only, which older releases ignore.
- **Sync:** `reload.ts`, `plan.ts`.
- **Upstream:** maybe for `decision` (general, no fork names).

### Reports a restart lost go after the next start (this PR)

- **What:** 10 seconds after a start, each idle linked session whose newest run ended with an answer in the last 6 hours reports it to its lead, as `watch` would have; the report's key finds one already taken, and a thread's run that only the person drove is heard, not reported (`#catchUp` in `linked-sessions.ts`; `PI_POCKET_REPORT_CATCH_UP_DELAY_MS` for tests).
- **Why:** a thread's report waited 15 seconds in memory (the coordinator's batch window), and a deploy restarted the server 21 seconds after the run ended: the coordinator never heard of it (sci-agent, 2026-11-29).
- **Files:** `linked-sessions.ts`.
- **Kind:** Core, C5 (reports are a linked-session mechanism every lead relies on).
- **Sync:** `watch` in `linked-sessions.ts`.
- **Upstream:** yes: upstream loses a report the same way when a restart comes between a run's end and its delivery.

### Run-end reports keyed by the run's answer, owed when the lead cannot take them (this PR)

- **What:** a report is keyed by its run's answer (else its input), read from the inputs that the commit which ended the run settled (`app.endedBy`), so a run that starts next changes nothing, and the answer is found past any number of tool results. Only the lead's checks apply: a worker in plan mode reports. A report the lead cannot take now (a spend limit, someone else's turn: a 409) is owed and tried again when a limit changes and every 30 seconds, with one notice, instead of being lost.
- **Why:** ported from upstream pi-pocket 0.33.0 (`ad844781`, "a worker's run-end report is not lost"), written into this fork's `linked-sessions.ts` (the catch-up sweep, batch windows, and heard thread answers stay the fork's).
- **Files:** `linked-sessions.ts`, `app.ts` (`endedBy`).
- **Kind:** Core, C5.
- **Upstream:** has its own version.

### Subagent answers bounded and fenced (this PR)

- **What:** a subagent's answer reaches its parent as `<subagent-report>…</subagent-report>`, defanged, at most 6,000 characters (head and tail kept). The transcript's report card shows what is inside the tags.
- **Why:** ported from upstream pi-pocket 0.33.1 (`a5abc409`, CE-05): an unbounded answer filled the parent's context, and an unfenced one could read as the parent's own words.
- **Files:** `extensions/subagents.ts` (`formatSubagentAnswer`), `web/transcript.js`.
- **Kind:** Core, C5.
- **Upstream:** has its own version.

### Two upstream fixes taken as they are: gateway limits, Windows reveal (this PR)

- **What:** a usage limit from a multi-backend gateway (`openrouter`, `vercel-ai-gateway`, `cloudflare-ai-gateway`) or a namespaced route (`vendor/model`) holds for that model, not the whole account (`limits.ts`). On Windows, Reveal in Explorer opens a visible window (`reveal.ts`).
- **Why:** upstream pi-pocket `4e4035c3` and `440975c4`, applied unchanged with their tests: the code they change is as at the fork point.
- **Kind:** Core fixes.
- **Upstream:** theirs.

### A background task that ends past a spend limit is told later, not lost (this PR)

- **What:** a task's end message that a spend limit holds back stays untold and goes once the session can take it: a limit changes, a run starts there, or a 30-second look finds the limit gone (`#untilAskable` in `background.ts`). Before, it was marked told and never sent.
- **Why:** ported from upstream pi-pocket `08cbb2c2` (O-13), written into this fork's `#tell`.
- **Files:** `background.ts`.
- **Kind:** Core fix.
- **Upstream:** has its own version.

## Small additions

### #12 Pi's reactions (`d43c215c`)

- **What:** the built-in `react` module (`react` tool): Pi puts an emoji on the person's newest message, and takes it off.
- **Why:** a quick sign that Pi saw the message, as in Claude Projects.
- **Files:** `src/server/extensions/react.ts` (new), `reload.ts`, `room.ts`, `docs.ts` (comment), `plan.ts`, `web/transcript.js`, `web/store.js`, `web/style.css`.
- **Kind:** Extension, C6. It writes core's `ReactionsDoc` as `pi`.
- **Sync:** `reload.ts`, `room.ts`.
- **Upstream:** maybe.

### Fixes for the test suite: a watch of each folder, two upstream fixes (this PR)

- **What:** on Linux, `watchTree` (`reload.ts`) watches each folder instead of one recursive watch. Two upstream commits are taken as they are: `13bc7c82` (a sleeping stall watch counts as there, so a message to a subagent starts no second one) and `3ac1b8ec` (a subagent's asking and answering times come from the app's clock). The tests make their temporary folders under `tempBase()` (`test/temp-base.ts`), and `prompt-budget` gives pi-talaria's own tools a budget of their own.
- **Why:** Node 24's recursive watch on Linux follows each file by its inode, so after a save by rename it told nothing more of that file, and tabs did not reload for it. Without the upstream fixes, two stall watches reported the same stall twice and stopped the same call twice. The test changes let the suite pass where `TMPDIR` is in a dot folder or a group-writable one, and with a umask of 002.
- **Files:** `src/server/reload.ts` (`watchTree`), `src/server/extensions/subagents.ts` (upstream's).
- **Kind:** Core, C1 (a bug fix in core's own code); the subagents part is upstream's.
- **Sync:** the two upstream commits come again with the next merge of `upstream/main`, as the same change: take upstream's side. `watchTree` in `reload.ts`.
- **Upstream:** yes for `watchTree` (no fork names; it has its test), and for `tempBase()` in the tests.

## Single-user and one look (removals)

These PRs remove upstream features that a single-user install does not need. They are the biggest source of sync conflicts: upstream keeps changing these files.

| PR  | Commit     | What went                                                                                                                                                                       | Main files removed                                                                                                                                                            |
| --- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #10 | `55c45146` | Multiplayer: side chat, reactions by people, pins, shared notes, typing, presence, take turns, People panel, avatars, Ask someone. Kept: Sign in another device, notifications. | `avatars.ts`, `collab.ts` (part), `extensions/ask-someone*`, `web/chat.js`, `web/notes-drafts.js`, `web/avatar.js`                                                            |
| #13 | `66a9563a` | Themes, Omarchy palettes, tiling, density and width, the rail, session tabs, slot layouts, the extension gallery, self-updates. One look after Claude Code.                     | `themes*`, `http/theme-routes.ts`, `omarchy.ts`, `gallery.ts`, `gallery/*`, `extensions/gallery.ts`, `updates.ts`, `extensions/updates.ts`, `npm-install.ts`, `npm-update.ts` |
| #14 | `e85b2970` | The sidebar's rail and session tabs; the sidebar is one column after Claude's desktop app.                                                                                      | `web/session-tabs.js`, `web/tab-order.js`                                                                                                                                     |
| #16 | `59272471` | Peek tiles and the places tile wall; Subagents folds into Running now (`web/board-tabs.js`, `web/on-screen.js`, new).                                                           | `web/peeks.js`                                                                                                                                                                |
| #17 | `7cf9d29c` | Lancet Guard and `CoreSecrets.blocked`. Approvals from hooks stay.                                                                                                              | `lancet.ts`, `extensions/guard.ts`                                                                                                                                            |
| #18 | `1d3c104f` | The Session tags module. The session list's extension points stay.                                                                                                              | `extensions/session-tags*`                                                                                                                                                    |
| #19 | `1d85b26f` | Per-session Instructions for Pi. Stored instructions stay on old sessions.                                                                                                      | routes and sheet                                                                                                                                                              |
| #20 | `b7eeb17b` | Lesson memory (`memory` tool, `pocket.memory`). `memory_files` (#7) replaces it.                                                                                                | `memory.ts`, `extensions/memory.ts`, `collab.ts`                                                                                                                              |
| #21 | `9ec30910` | Continue a Pi session.                                                                                                                                                          | `pi-sessions.ts`, `web/sheets/pi-sessions.js`                                                                                                                                 |

- **Kind:** Removal. Each removed module was optional (C6), so a single-user fork can drop it.
- **Sync:** when upstream changes a removed file, the merge shows a modify/delete conflict: keep the deletion (`git rm`). When upstream changes code that calls into a removed part (`app.ts`, `commands.ts`, `http/api.ts`, `room.ts`, `web/store.js`, `web/style.css`, `web/sheets/menu.js`, `web/launcher.js`), take upstream's change and drop the calls again. A new upstream feature built on a removed part (themes, the gallery, chat) needs a decision.
- **Upstream:** no.
- **Not removed:** `src/server/update-state.ts` and `src/server/extensions/updates/` (`index.js`, `style.css`) are still in the tree. The launcher still reads `update-state.ts` to undo an old self-update. The `updates/` folder has no server module now; it can go in a later cleanup.

## Layout and look

| PR  | Commit     | What                                                                                                  | Files                                                                                                                                        | Kind                | Upstream                   |
| --- | ---------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | -------------------------- |
| #22 | `5a7ecc8f` | Separated cards (tiled windows with 8px gaps) as the fixed look                                       | `web/style.css`, `web/theme.js`, `web/index.html`, `launcher.js`                                                                             | Core (presentation) | no                         |
| #23 | `45609698` | No accent ring on the focused card                                                                    | `web/style.css`                                                                                                                              | Core (presentation) | no                         |
| #24 | `2aedf9e3` | The sidebar's places act as tabs; one highlighted at a time                                           | `web/sessions.js`, `web/extension-ui.js`                                                                                                     | Core                | maybe                      |
| #31 | `4182e248` | The app menu opens from the sidebar's foot; the top bar's ⋯ is the session's; docs say "Settings → …" | `web/sheets/menu.js`, `web/sessions.js`, many docs                                                                                           | Core                | no                         |
| #32 | `95638833` | Home page: no top-right ⋯                                                                             | `web/home.js`, `web/style.css`                                                                                                               | Core                | no                         |
| #33 | `04f0a598` | The title no longer opens the session menu                                                            | `web/app.js`                                                                                                                                 | Core                | no                         |
| #34 | `1e6bb4f3` | Drag-resize the side dock: one shared width (`web/dock-edge.js`, new)                                 | `web/dock-edge.js`, `web/files-panel.js`, `web/browser-panel.js`                                                                             | Core (C5)           | maybe                      |
| #35 | `e9ebe446` | Resize handles in the gap between cards (`.gutter`)                                                   | `web/app.js`, `web/style.css`                                                                                                                | Core                | no                         |
| #36 | `06311a5d` | A tab change in the dock does not replay the pop-in                                                   | `web/app.js`, `web/style.css`                                                                                                                | Core                | no                         |
| #37 | `bd943480` | One Side panel button (`core:dock`); no Design button; `PanelSpec.topbar: false`                      | `web/side-dock.js`, `web/extension-ui.js`, `types/pocket.d.ts`                                                                               | Core (C5)           | yes for `PanelSpec.topbar` |
| #45 | `61462d70` | Phones: one ground color, `.status-cover`, the keyboard (`web/keyboard.js`, new), the bottom gap      | `web/style.css`, `web/index.html`, `web/keyboard.js`, manifest                                                                               | Core                | yes (iOS fixes)            |
| #48 | `5c083483` | Phones: a smaller gap under the status line                                                           | `web/style.css`, `web/index.html`                                                                                                            | Core                | maybe                      |
| —   | —          | Settings page (Claude desktop style: nav + search left, rows right) replaces the app menu list        | `web/sheets/settings.js` (new), `web/ui.js` (`SheetInline`), `web/sheets/menu.js`, `web/sheets.js`, `web/sessions.js`, `web/style.css`, docs | Core (C5)           | maybe (`SheetInline`)      |

- **Why:** the owner wants the look of Claude Code's desktop app, on a phone too.
- **Sync:** `web/style.css` changed in about 4,800 lines and is the worst hot spot. Take upstream's rules for features the fork keeps, and keep the fork's layout rules (`.window` cards, `.gutter`, `dock-steady`, the phone rules under 960px).

## Self-development (release slots, sandbox, dev instances)

| PR  | Commit     | What                                                                                                                                                                               | Files                                                                                                                                      |
| --- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| #25 | `8b0b6c8d` | Release slots: read-only copies of a commit in `<data>/releases/slots/<id>/`; `pi-pocket versions`, `rollback`, `release install`. `PI_TALARIA_NO_SLOT=1` opts out.                | `src/launcher/boot.ts`, `data-dir.ts`, `releases-cli.ts` (new), `src/server/releases.ts` (new), `bin/pi-pocket.js`, `src/launcher/main.ts` |
| #26 | `b3f76d2d` | Update from the app, on trial, with a database copy and automatic rollback                                                                                                         | `src/server/release-manager.ts` (new), `releases.ts`, `main.ts`, `http/api.ts`                                                             |
| #27 | `2f41867e` | The Versions sheet                                                                                                                                                                 | `web/sheets/versions.js` (new), `web/sheets/menu.js`, `web/launcher.js`                                                                    |
| #28 | `480fb877` | Sandbox mode: `--sandbox` on a copy of the data reaches nothing outside (`PI_TALARIA_SANDBOX`)                                                                                     | `src/server/sandbox.ts` (new), `app.ts`, `background.ts`, `processes.ts`, `main.ts`                                                        |
| #29 | `4fec7599` | Dev instances: the `dev_instance` tool and `/api/dev`                                                                                                                              | `src/server/dev-instances.ts`, `extensions/dev-instances.ts` (new), `host.ts`, `releases.ts`, `reload.ts`                                  |
| #56 | `81d4a557` | Sandbox: the copy's background work that sends a session a message stops too, and the runs `quietCopy` stops are no `run.ended`, so no lead hears of them and sends the work again | `src/server/sandbox.ts`, `app.ts`                                                                                                          |
| #30 | `3b81e046` | Data versions: `DATA_VERSION` and `READABLE_FROM`, `preflight`; the expand and contract rule in AGENTS.md                                                                          | `src/server/data-version.ts` (new), `releases.ts`, `release-manager.ts`, `main.ts`                                                         |
| #55 | (PR #55)   | Dev instances work on a copy of the pip folder (`PI_TALARIA_PIP_DIR`, `PI_TALARIA_PIP_FROM`): Project settings' Save there no longer writes the real `project.json`                | `src/server/talaria-pip.ts` (new), `dev-instances.ts`, `main.ts`, `extensions/talaria-projects.ts`                                         |

- **Why:** upstream's self-update (removed in #13) ran on the live checkout. Slots let the owner try a change on a copy, switch on trial, and go back.
- **Kind:** Core, C2 (the rules for how data lasts) and C1 (owner-only routes). The `dev_instance` tool is an extension (C6). The pip copy (#55) is core in `dev-instances.ts` (C4: a sandbox must not write outside its copy), with the path mapping in `talaria-pip.ts`, used by Projects.
- **Sync:** mostly new files, so few conflicts. Watch `bin/pi-pocket.js`, `src/launcher/main.ts`, `src/server/main.ts`, and the `PI_POCKET_*` options there.
- **Upstream:** maybe. Slots, `preflight`, and data versions are general; the names (`PI_TALARIA_*`, "pi-talaria" in words) must change first.

## Pi packages: keep them upgradable

The seven `@earendil-works/*` packages (`chord`, `pi-ai`, `pi-codemode`, `pi-coding-agent`, `pi-durable`, `pi-mcp`, `pi-schema`) are the layer this app runs on. They must stay upgradable from upstream ([earendil-works/pi](https://github.com/earendil-works/pi)):

- **From npm only, one exact version for all seven.** They are released together; `package.json` pins each to the same version (no `^`).
- **No changes of ours inside them.** No `patch-package`, no edits in `node_modules`, no copied source, and imports only from their published entry points (never `dist/` or `src/`). What Pi Durable does not do, our code does on top of it: an extension, a hook, or a wrapper.
- **Upgrade soon after each release**, one PR per release (or per jump):
    1. Read `packages/durable/CHANGELOG.md` (and the other packages' "Breaking Changes") from our version to the new one.
    2. Set the seven versions, `npm install`, then `npm run check`: the type errors are the call sites to change. Also search for shapes the types do not catch (hook results, parks, signal states written in plain objects).
    3. If a release migrates stored data (a SQLite schema version), raise `DATA_VERSION` and `READABLE_FROM` in `src/server/data-version.ts`, so a rollback never starts an older release on data it cannot open, and take a database copy before the first start (a release switch takes one by itself).
    4. `npm run check && npm run lint && npm test`, then note the upgrade in the list below.
- **Upgrades so far:** 1.6.0 (fork point) → 1.8.0 (this PR; 1.8.0 moves `pocket.sqlite` from schema 2 to 3, so data version 2).

## Taking features from upstream pi-pocket

Upstream pi-pocket is a reference, not a branch to merge: the fork changed and removed too much (see above), and a merge would bring back removed features in every conflict.

1. **See what is new** (a shallow, blob-less clone is enough):

    ```sh
    git clone --filter=blob:none https://github.com/TannerMidd/pi-pocket /tmp/pi-pocket
    git -C /tmp/pi-pocket log --no-merges --oneline 8892071f..origin/main
    ```

2. **Choose.** Port fixes and features in what the fork keeps (Agent Teams, subagents, linked sessions, background, schedules, limits, files, security). Skip what the fork removed (see [Single-user and one look](#single-user-and-one-look-removals)) unless the owner asks.
3. **Port by hand**, one PR per topic: read the upstream diff, write the change in this code, bring its tests. Name the upstream commits in the PR and in its entry here.
4. **Never push to upstream.**

### A thread's checklist shows in its conversation, as a card that folds (this PR)

- **What:** a thread's `project_thread checklist` shows as a card in its own conversation, at its newest update (earlier updates stay lines in their groups), as Claude's threads show theirs, instead of a list pinned above the thread in the Threads panel. The card has its header, the count, and a chevron; a tap on the head folds it, and it starts folded once every step is done. The generic part: `pocket.toolCall` takes `card(args)` (a kind of card, or nothing) and `Card` (its component, under a Guard), and the transcript draws the newest call of each kind with it (`callCard`, `newestCards` in `web/turns.js`).
- **Why:** the person could not fold or dismiss the pinned list (2026-11-30). Pi has no built-in todo tool: its `todo.ts` example extension shows its list as each call's result in the conversation, and its plan-mode example as a widget above the editor.
- **Files:** `web/turns.js`, `web/transcript.js`, `web/extension-ui.js`, `src/server/extensions/talaria-projects.ts` (prompt line), `talaria-projects/index.js`, `talaria-projects/style.css`, `docs/features.md`, test `talaria-projects-ui.test.ts`.
- **Kind:** Core, web (a new `pocket.toolCall` field), and Extension. No data change.
- **Sync:** `web/turns.js`, `web/transcript.js`, `web/extension-ui.js`.
- **Upstream:** maybe for `card` (general, no fork names).

### Plugins page and MCP connectors with sign-in in the app (this PR)

- **What:** a **Plugins** place in the sidebar, after Scheduled, and a page laid out as Claude desktop's Plugins page: a search, filters (All, Connectors, Skills, Extensions), a sort, an **Add** menu (connector, skill, extension), the owner's connectors, skills, and extension modules with a ⋯ menu on each row, details in a sheet, and suggested connectors. MCP connectors are a built-in module now (`mcp.ts`, from the owner's drop-in of 2026-11-28, same name and settings): a connector signs in with a click, as Claude's do: the browser goes to the server's sign-in and comes back to the app's own address (`/?mcp-sign-in=1`), where the Plugins module finishes it. The sign-in opens in a new tab (opened during the click, with no opener), which tells the first tab on a `BroadcastChannel` and closes. The waiting sign-in is a file (`x.mcp/sign-in-<server>.json`), so a reload of the module in between loses nothing; pasting the address is still there for a device the browser cannot come back from. Core: `web.reload()` (a module loads itself again, instead of touching its own file), `RailSpec.last` (a place after the app's own), and `pocket.openExtensions()`.
- **Why:** MCP sign-in was a command whose loopback redirect never loads from another device (the person had to copy a failed address), a reload in between lost the sign-in, and servers were JSON in a settings field (2026-11-30).
- **Files:** `src/server/extensions/mcp.ts`, `plugins.ts`, `plugins/index.js`, `plugins/style.css` (new), `reload.ts` (`ORDER`, `TITLES`), `extension-web.ts`, `host.ts`, `app.ts`, `web/extension-ui.js`, `web/sessions.js`, `types/pocket.d.ts`, `docs/extensions/reference/web.md`, `pocket.md`, `docs/features.md`, `docs/map.md`, tests `mcp-plugins.test.ts`, `extension-ui.test.ts`.
- **Kind:** Extension, C6 and C13 (both modules use only `host`, `web`, and `pocket`; the Plugins page calls the app's own `/api/extensions` and `/api/extension-settings/mcp` as the owner's tab does); the three API members are Core, C5 and C7, in their own commits. No data change.
- **Sync:** `reload.ts`, `extension-web.ts`, `web/extension-ui.js`, `web/sessions.js` (`Nav`).
- **Upstream:** yes for `web.reload` and `RailSpec.last` (no fork names); maybe for the MCP module.

### Project settings rebuilt as Claude's (this PR)

- **What:** Project settings is a dialog laid out as Claude's Project settings and the app's Settings page (sections on the left, rows on the right): **General** (name and icon, an emoji shown in the sidebar; "What do you want to work on?", up to 8,000 characters, which the coordinator and threads get as `<project-goal>`; the coordinator's and threads' models, saved as they change; **Continue threads automatically when usage limits reset**; Archive or Unarchive; Delete, which archives and removes the project's sessions and moves its folder to `~/pip/deleted/`), **Memory** (Project instructions: the project's `AGENTS.md`, up to 16,000 characters, which every thread now gets as `<project-instructions>`; the auto memory files with a preview line and when each changed, each opening to edit or delete; "Tell Claude what to change or remove", a message to the coordinator through `host.inbox`), **Environment** (the repository, the folders threads may work in, and whether each thread gets a worktree), **Usage** (threads done, pull requests, lines changed from `gh`, artifacts; tokens by kind; a table of threads by tokens and share), and **Advanced** (Pause and Resume; debug access: another project's coordinator and threads may read this project's chat and threads for 1, 7, or 30 days, with `project_thread debug`). "Restart Claude" is left out. New `project.json` keys: `icon`, `goal`, `autoContinue` (only `false` is kept), `paused` (when), `debugAccess` (`[{ project, until }]`). Core: `host.holdWork(hold)`: a hold says why work in a conversation may not go on now; `Spend` refuses held work as it refuses work past a spend limit and stops a held run (on `recheck`, a spend limit change, or a provider-limit wait that begins or ends). A paused project holds all its work; a project that does not continue by itself holds a run while it waits for a usage limit, which stops it.
- **Why:** match Claude Projects' settings (2026-11-30); the old dialog held only the models.
- **Files:** `src/server/spend.ts`, `host.ts`, `app.ts`, `test/public-types.ts` (core commit); `src/server/extensions/talaria-projects.ts`, `talaria-memory.ts` (a file's preview), `talaria-projects/settings.js` (new), `talaria-projects/index.js`, `talaria-projects/style.css`, `docs/features.md`, `docs/map.md`, test `talaria-projects.test.ts`.
- **Kind:** Extension, C6 (the settings, routes, prompt lines, and tool action use `host`, `web`, and `pocket`); `host.holdWork` is Core, C7, in its own commit. No stored data changes shape: the new keys are optional, and an older release ignores them.
- **Sync:** `spend.ts` (`check`, `heldBack`), `app.ts` (`#limitsChanged`).
- **Upstream:** maybe for `host.holdWork` (general; no fork names).

### A project's own side panel; Design on a session's top bar (this PR)

- **What:** beside a project's coordinator the side dock is the project's alone, as in Claude Projects: **Threads**, **Context** (what it works on, instructions, folders, memory), and **Artifacts** (every artifact of the coordinator, its threads, and their helpers, resolved ones too, as cards with a preview; route `GET projects/:id/artifacts`), and no Files, Changes, Browser, or Design. A thread in full view is a plain session: a session's dock, no project tabs. Design's button moved from the sidebar to the top bar of the session it works on (never a coordinator's). The Threads panel's memory button moved into Context. Core: `PanelSpec.tab()` may answer `"only"` (the dock is that module's alone; `dockOwner()` in `web/extension-ui.js`), and a panel whose `tab` answers false does not show.
- **Why:** the user found Threads beside a thread in full view, and a Design panel bound to no visible session, confusing (2026-11-30); they asked where a project's artifacts are (in each session's `pocket.artifacts` doc, not files).
- **Files:** `web/extension-ui.js`, `web/side-dock.js`, `web/app.js`, `types/pocket.d.ts` (core commit); `src/server/extensions/talaria-projects.ts`, `talaria-projects/index.js`, `talaria-projects/style.css`, `design/index.js`, `docs/features.md`, `docs/map.md`, `docs/extensions/reference/pocket.md`, tests `talaria-projects-ui.test.ts`, `design-ui.test.ts`.
- **Kind:** Extension, C6 (the panels and route use `pocket` and `web`); the `"only"` tab answer is Core, C7, in its own commit. No stored data changes.
- **Sync:** `web/app.js` layout (`owned`), `extPanelShown`, `topbarItems`.
- **Upstream:** maybe for `tab()` answering `"only"` (general; no fork names).

### Tool-step groups show 3 steps, or 12 from the toggle at their foot (PR #75, this PR)

- **What:** a group of steps has three states: folded, 3 steps, and 12 steps. Every group opens at its newest 3 (unless Keep activity folded), in a box that keeps to the newest, the older ones fading out above, with a toggle at its foot, **Show more · N earlier steps**. That toggle shows 12, which scroll by hand and follow the newest again only from their foot; **Show less** goes back to 3. A click on its line folds it, or opens it at 3, never at 12. A jump to one of its answers shows 12 (`TimelineWindow` in `web/transcript.js`, `activityRows`, `PEEK_STEPS`, `TALL_STEPS` in `web/activity-fold.js`).
- **Why:** long runs of commands filled the conversation (2026-11-30); once opened whole a group could not go back to 3 (2026-12-01): the person asked for these three states, with a hint that more steps are above.
- **Files:** `web/activity-fold.js`, `web/transcript.js`, `web/style.css`, `docs/features.md`, tests `activity-fold.test.ts`, `activity-peek-ui.test.ts`.
- **Kind:** Core, C10 (activity groups are the transcript's own drawing, which a module could change only by patching core). No data change.
- **Sync:** `ActivityGroup` in `web/transcript.js`.
- **Upstream:** maybe (no fork names).

### The subagents bar goes by itself; a thread's ⋯ menu lists its agents (this PR)

- **What:** the subagents bar above the message box goes by itself once none of the session's subagents works or has a report on its way (as if put away), and a failure nobody dealt with keeps it up with its ×. In a project thread's ⋯ menu (the Threads panel), its subagents and its helpers (agent team) are listed under **Running** and **Done**, newest first, refreshed every 3 seconds while open; a helper opens in the panel, a subagent in full view. The menu reads the app's own `GET /api/subagents`, as the subagents board does.
- **Why:** a done bar waited for its × (2026-11-30); the menu said subagents show only in the thread's conversation.
- **Files:** `web/subagents.js`, `src/server/extensions/talaria-projects/index.js`, `talaria-projects/style.css`, `docs/features.md`, tests `subagents-ui.test.ts`, `talaria-projects-ui.test.ts`.
- **Kind:** Core, C10 for the bar (`web/subagents.js` is the app's own); Extension, C6 for the menu (it calls the app's own route, as the Plugins page does). No data change.
- **Sync:** `SubagentsBar` in `web/subagents.js`.
- **Upstream:** maybe for the bar.

### Threads use subagents when it helps; reports are the coordinator's to weigh (this PR)

- **What:** a linked session's run end is no report while its subagents work or their reports wait to go to it (`#helpersAtWork` in `linked-sessions.ts`): their reports wake it, and the end of that run reports. A run that a tool ends (a round whose calls all `terminate`) has no final answer: no report, and no "Pi finished" push (`alerts.ts`). `project_thread quiet` is that tool: a thread ends a run with nothing for the coordinator, and the coordinator ends one with no reply to the person. The coordinator's rules now weigh each report (finished, failed, needs the person, or found what they asked: reply; progress: `quiet`), as Claude Projects' coordinator does; a thread's rules say a run's end is not a final report. The `subagent` tool's description says when to use one (as Claude Code's subagent descriptions do), and `kind: "explore"` gives a subagent only its parent's read and search tools, with a brief to change nothing.
- **Why:** threads rarely used subagents (user, 2026-11-30): the tool said only how, and a thread that stopped to wait for one sent the coordinator a half answer as its final report, then another; every stop forced a report the coordinator had to pass on.
- **Files:** `src/server/linked-sessions.ts`, `src/server/alerts.ts`, `src/server/extensions/subagents.ts`, `src/server/extensions/talaria-projects.ts`, tests `linked-report-hold.test.ts`, `subagent-tools.test.ts`, `talaria-projects.test.ts`.
- **Kind:** Core, C7, for the report hold, the terminated-run rule, and the push; Extension, C6, for `quiet`, the rules, and `kind`. No stored data changes.
- **Sync:** `linked-sessions.ts` (`#reportUnlessPersonal`, `#report`), `alerts.ts` (`#pushDone`).
- **Upstream:** yes for the report hold (upstream's leads get the same half answers); maybe for `kind: "explore"`.

### Wait for a subagent's answer, and `explore`: a search a subagent runs (this PR)

- **What:** `subagent` spawn and send take `wait: true`: the call returns the subagent's answer as its result instead of a report later (several in one round wait together). The reporter gives its report to the waiting call (`SubagentsDoc.waited`, by reporter id) while that call runs; a call that ended (stopped, or cut off by a restart) leaves the report to go as any other. A new tool, `explore` (a question; `model` when the owner lists models), spawns a `kind: "explore"` subagent with `wait` and returns only its answer, as Claude Code's Explore and its tools that a subagent runs (a web fetch) do: Pi asks a question instead of deciding to delegate. It waits for tool search beside `subagent`; a project's thread gets both from its start; a coordinator refuses it. The thread rules point reading across files to `explore`. `project_thread`'s description is shorter, so the fork's tools fit `FORK_LIMIT` again (#76 went over it).
- **Also:** Project settings → General has a **Subagents** model (`models.subagents` in `project.json`) and an **Explore** model (`models.explore`, unset: the subagents' one), as Claude Code sets a model by kind of subagent (`model` in its definition, else the main conversation's): a project's threads' helpers start on the one for their kind when Pi names no model, list or not, as owner-chosen thread models do. The order: the model the call names, then its kind's, then the thread's. The projects module offers `subagentModel(session, kind)` (`web.provide`), and `subagents.ts` reads it with `web.use("talaria-projects")`.
- **Also:** Project settings' model lists open under their button with a search box on top (`ModelSelect` in `talaria-projects/settings.js`): typing narrows them, arrows and Enter pick, Esc or a click outside closes. The app's other model lists (the model picker over the message box, Providers' subagent models, a custom endpoint's models) had a search already.
- **Why:** after #76 the user asked how Claude Projects' threads use helpers without being asked (2026-11-30): through tools that a subagent runs and a foreground wait, which pi-talaria lacked.
- **Files:** `src/server/docs.ts`, `src/server/extensions/subagents.ts`, `src/server/extensions/tool-search.ts`, `src/server/extensions/talaria-projects.ts`, `src/server/extensions/talaria-projects/settings.js`, `src/server/extensions/talaria-projects/style.css`, `src/server/talaria-project-models.ts`, tests `subagent-wait.test.ts`, `talaria-projects.test.ts`, `talaria-project-models.test.ts`, `talaria-projects-ui.test.ts`.
- **Kind:** Extension, C6. `SubagentsDoc` gains an optional field (`waited`): no data version change.
- **Sync:** `subagents.ts` (the reporter's `report` phase, the tool's end).
- **Upstream:** yes for `wait` (general); maybe for `explore`.

### The browser keeps sign-ins, uploads files, hands the page over, and asks before submitting (this PR)

- **What:** every session's page is a tab (in a window of its own) of the browser's profile on disk instead of an in-memory context per session, so a site signed in to once stays signed in for every session and across restarts. The cookies are copied to `browser/cookies.json` (0600) each minute and when the browser stops, and put back when it starts: cookies without an expiry survive too, and a server stop that kills the browser before it wrote its own loses nothing. The browser now stops with `Browser.close` first, so it writes its profile. A popup belongs to a page only when that page opened it. The app passes `Browsers({ shared: true })`; without it (tests that sign several people in at once) each session keeps a context of its own. The `browser` tool gains `upload` (`files` into a file field, or through the chooser a button opens, caught with `Page.setInterceptFileChooserDialog`) and `handoff` (`text`: what the person should do; the state carries `handoff`, the panel opens with a **Your turn** bar, and **Done, hand back to Pi** posts `browser/handback` and sends Pi a message). A `click` on a control whose label says Submit, Send, Pay, Place order, Delete, and the like is refused without `approved: true`, which the guide says to pass only after the person said yes. The keyboard bar on phones gets a password switch (`type=password`, `autocomplete=current-password`) so 1Password or iCloud Keychain can fill it.
- **Why:** the user wants Pi to fill job applications (Interfolio): they sign in themselves in the Browser panel (with 1Password), Pi uploads the CV and fills the forms, and nothing is submitted without their yes. Sign-ins were lost across sessions, after 30 idle minutes, and on restart.
- **Files:** `src/server/browser.ts`, `src/server/browser/page.ts`, `src/server/browser/page-scripts.ts`, `src/server/extensions/browser.ts`, `src/server/extensions/plan.ts`, `src/server/http/browser-routes.ts`, `web/browser-panel.js`, `web/store.js`, `web/style.css`, `docs/features.md`, `docs/map.md`, test `browser.test.ts`.
- **Kind:** Core, C1 (the browser engine and its panel are core); the tool's actions are in the browser extension. No data version change (`cookies.json` is new, and an older release ignores it).
- **Sync:** `browser.ts` (`#create`, `#discard`, `#stopBrowser`, `#reap`), `page.ts` (`targetEvent`, `state`), the panel's `TypeBar`.
- **Upstream:** maybe: `upload` and `handoff` are general; the shared profile is a policy change upstream may want behind an option.

### Long tool results go to a file the agent can read (this PR)

- **What:** core's `afterTool` hook (`pocket-core` in `app.ts`) hands every model-issued result, after hidden values are out, to `ToolOutputs` (`tool-output.ts`). Text past Pi Durable's default limits (50 KB or 2,000 lines) is saved whole to `<data>/tool-results/<conversation>/<tool>-….md`, and the model gets its first 10 KB or 200 lines, the path, and a line to read the file (read with offset and limit, or grep) instead of fetching the source again, as Claude Code does. Bash's spill file (`full_output`, in the temporary folder) moves there, with hidden values taken out; the output object stays the same, so the harness still reports its own cut. A codemode script's nested calls are left alone (the script filters them); codemode's own budget saves its full text there too. A background read past 20,000 characters saves what it read (`full` from `BackgroundTasks.read`, up to 8 MB). The browser tool's `evaluate` and `console` text passes up to 4 MB instead of stopping at 20,000 characters, so core saves the rest. Files older than 30 days go at start. The prompt's guidelines say to read the saved file, and subagents are told to put long material in a Markdown file and report its path.
- **Why:** a thread said "The full text came back cut off, so I am getting the PDF directly" (user, 2026-12-01). Pi Durable's harness keeps the first 50 KB of any result (`boundContent`) and drops the rest with no copy; the browser stopped at 20,000 characters, also with no copy.
- **Files:** `src/server/tool-output.ts` (new), `src/server/app.ts`, `src/server/background.ts`, `src/server/extensions/background.ts`, `src/server/extensions/browser.ts`, `src/server/extensions/codemode.ts`, `src/server/extensions/prompt.ts`, `src/server/extensions/subagents.ts`, `docs/map.md`, `docs/architecture.md`, `docs/features.md`, test `tool-output.test.ts`.
- **Kind:** Core, C1, for the hook and `BackgroundTasks.read` (every tool's result passes core's hook, as hidden values do); Extension, C6, for the browser, background, codemode, prompt, and subagent changes. No stored data changes (`tool-results/` is new; an older release ignores it).
- **Sync:** `app.ts` (`pocket-core`'s `afterTool`), `background.ts` (`read`).
- **Upstream:** yes: upstream has the same silent cut.

### Linked messages keep a module's tags paired (#104)

- **What:** a message to a linked session can be a string or parts: plain text, which core defangs, and `{ markup }` that the calling module built itself, which core keeps. Projects builds `<project-message …>…</project-message>` and `<cited author="user">…</cited>` as markup, with the coordinator's text and the person's words as plain text. Before this, `defang` ran over the whole message, so the app's own closing tags became `‹/project-message>` and `‹/cited>` while their opening tags stayed: the model got unbalanced tags, and the transcript showed the broken closing tags. Only untrusted text is defanged now; closing tags in it still cannot close the app's tags.
- **Why:** the person saw `‹/project-message>` and `‹/cited>` in another project's thread message and asked whether the tags were broken (2026-12-15). Model text and the person's words with `</project-message>` or `</cited>` are still escaped.
- **Files:** `src/server/host.ts`, `src/server/linked-sessions.ts`, `types/pocket.d.ts`, `docs/extensions/reference/host.md`, `docs/extensions/reference/api-versions.md`, `docs/extensions/linked-sessions.md`, `docs/extensions/host.md`, `docs/architecture.md`, `docs-site/src/reference-check.mjs`, test `linked-sessions.test.ts` (core commit, `b627880e`); `src/server/extensions/talaria-projects.ts`, `docs/features.md`, test `talaria-projects.test.ts` (extension commit, `61ff052e`).
- **Kind:** Core, C4 (fence protection) and C7 (a small extension point on linked sessions), with Projects as its user (C15), in the core commit; Extension, C6, in the extension commit. No stored data change.
- **Sync:** `linked-sessions.ts` (`#deliver`, `start`, `send`), `host.ts` (`LinkedSessionsApi`).
- **Upstream:** maybe for the message parts (general; no fork names).

#### Hardening follow-up: a route's message must be plain text, and a malformed part is a clear error (#106)

- **What:** `forRequest(source, actor).start` (the request-bound `request.linkedSessions.start` a route gets) now rejects a `message` that is not a string with a 400, before `#start` runs: that entry point forwards whatever a browser route's JSON body gave it, which `LinkedMessage`'s compile-time type does not check at run time, so an untrusted body naming its own `{ markup }` part could have reached `#deliver` and skipped `defang`. Separately, `fencedMessage` and `flatMessage` now check each part of an array `LinkedMessage` is a string or an object with a string `markup` (`partMarkup`); a part built wrong (for example `{ markup: undefined }`, which inserted the word `undefined`) throws a clear `TypeError` instead.
- **Why:** PR #104's review found that message parts, added so a module's own markup stays paired, had no runtime guard against a route forwarding an untrusted body as parts, and no check that a part's `markup` is a string.
- **Files:** `src/server/linked-sessions.ts`; test `linked-sessions.test.ts`; `docs/extensions/linked-sessions.md`, `docs/extensions/reference/host.md`.
- **Kind:** Core, C4 (protects against an attack: an untrusted body skipping the fence). No stored data change, no `DATA_VERSION` change.
- **Sync:** `linked-sessions.ts` (`forRequest`, `fencedMessage`, `flatMessage`).
- **Upstream:** maybe for the message parts, as #104 was.
