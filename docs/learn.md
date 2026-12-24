# Learn: playground plugins

Learn is hands-on: short lessons where you write real code and checks tell you at once whether it works. Each topic is a **plugin** you install if you want it. This page explains how the new Learn works, the plugin format, and how to add a plugin. The plan behind it, with what comes in later phases, is [`learning-playgrounds-plan.md`](learning-playgrounds-plan.md).

The old Learn (technologies, AI-written concepts, routines, recall) is still there at `/learn-classic` until plan phase 8 removes it. Its data is wiped then, not migrated.

## What you see

| Page | Path | What it shows |
|---|---|---|
| Learn home | `/learn` | Today's minutes against the daily goal (20 by default), the streak and its free day, where to continue, what to review, and your plugins |
| A plugin | `/learn/:pluginId` | Its lessons and steps, done or not, and Continue |
| A step | `/learn/:pluginId/:lessonId/:stepId` | Full width: the lesson list, the step (idea, "Say this in the interview", task, help) and the editor with live checks |
| Plugins | `/learn/plugins` | The library: install and remove, "Works offline" badges, a details panel |
| Path | `/learn/path` | One path across your plugins, built from a goal (your next interview's skills, or skills you pick), or plugin by plugin |
| Progress | `/learn/progress` | Totals, readiness by the job's skills, weak spots, the last 5 weeks, a table per plugin |

`/learn/:pluginId/:lessonId` without a step opens the lesson's first step not passed yet.

### The daily loop

- **Today's Learn card** (on Today, under the mission) shows the minutes against the daily goal (change it there), the streak with its free day, and a routine that fills the goal in this order: the daily mission, the step you stopped in, the reviews due today (one item, about two minutes each), lessons for the next interview, then the next lessons of your plugins. The mission, the unfinished step and due reviews are always there; the rest only while minutes are left. Below it, this week's days. (`packages/playgrounds/src/loop/routine.ts`, `features/learn/TodayLearnCard.tsx`.)
- **Spaced review.** A pass that was hard (more than two red runs reported, a hint, or the solution) puts the step in review for tomorrow. Opening a due step starts it again from the starter, with a "Review" note; its pass is rescheduled with SM-2 from `packages/shared` (about 6, then 15 days), and three clean reviews take it out. A review that needs the solution starts the ladder again. Plugins can't ship fresh variants yet; `ReviewItem.variant` is the seam for phase 6's AI variants. (`loop/review.ts`.)
- **The path by goal** (`/learn/path`). The goal is the next interview (the soonest prep: its job's technologies and its "Learn first" topics), or skills you pick (kept on this device for now). Each skill is matched to plugin lessons: a plugin's topic ("PostgreSQL") takes all its lessons; other words ("window functions", "GraphQL fragments") take the lessons whose titles or steps name them. Matched lessons come in each plugin's order, in four stages: *Foundations* (done), *Core for this job* (started, then up to three of the most asked about), *Next up*, and *Stretch* (projects and nice-to-know). Lessons of plugins you removed show **Install**; skills no plugin covers are named. "By plugin" lists every lesson. (`loop/path.ts`.)
- **Progress** (`/learn/progress`): steps done, minutes this week, the streak, checks passed on the first try (no red run reported, no hint, no solution), readiness for each goal skill (the share of its steps passed), weak spots (the review list, with why and when), the last five weeks, and a table per plugin.
- **Read in depth** on an interview prep lesson opens the plugin lesson that teaches the topic (installing the plugin if needed). Only when no plugin matches does it add the topic to the old Learn as before.
- **The assistant** can start a lesson: `START_LESSON` ("teach me GraphQL fragments"), see `docs/assistant.md`.

Learn is **dark by default** (user decision, 2026-12-24): while a Learn page is open it shows dark unless you chose Light in Settings → Appearance. The rest of the app keeps its own theme for now. The editor is CodeMirror 6 with One Dark.

### One step

1. Read the short idea, then the task.
2. Edit the starter. About 0.7 s after you stop typing, the checks run by themselves (Ctrl+Enter runs them now). Each check is one line: ✓ with its name, or ✗ with "expected … got …" and a friendly message.
3. Stuck? **Hint 1** is the plugin's own hint (offline, free). The **solution** is behind the tutor's escalation gate: open a hint first, spend ten minutes on the step, or confirm "Show the solution anyway". Once your checks pass it is free.
4. All green: the step is saved as passed and **Next step** moves on.

Help follows the binding tutor policy (`packages/ai/src/agents/policy.ts`): no code below SHOW_SOLUTION. Plugin hints are rungs below the solution, so they go through `enforceNoCode` like any tutor answer, and a code block in a hint is replaced by a notice. A test checks every built-in hint (`packages/learn/src/features/learn/learn.test.tsx`). The AI rungs (Explain the red check, more hints, review my code, explain it back) come in plan phase 2 and use the same seam (`features/learn/help.ts`).

## Where code runs

Learner code and plugin check code run on your own machine, in workers, never in the page:

| Runner | Used by | How |
|---|---|---|
| `wasm-sql` | `sql` | Real PostgreSQL (PGlite) in a worker. The plugin's `seed.sql` builds the sample database once (about 15 s), which is then cached in IndexedDB. Read-only checks run inside `BEGIN READ ONLY … ROLLBACK` on a warm database; a check that changes data gets a fresh copy, thrown away after. A check that runs past 20 s gets its worker killed (PGlite has no working `statement_timeout`) |
| `wasm-js` | `graphql` | QuickJS (WebAssembly) in a worker, with the plugin's library. QuickJS cuts off loops at the plugin's `timeoutMs`; the worker is killed if it does not answer a few seconds later |
| `node` | later (REST, ORM, Testing, Next.js, AWS) | A Node sidecar started by the desktop (plan phase 4) |

Script checks and plugin libraries run inside QuickJS (`packages/playgrounds/src/quickjs/host.ts`): the desktop's CSP forbids `eval` in the webview, and plugin code must never reach the app's session token. Host functions such as `ctx.q(sql)` are async; timers inside QuickJS are virtual.

## The plugin format (version 1)

A plugin is a folder of plain files. The code that runs them ships in Offerpath.

```
plugins/sql/
  plugin.json
  seed.sql                     runtime.seed (wasm-sql)
  checks-lib.js                runtime.checkLib: helpers every script check can use
  questions.md                 the interview questions page
  lessons/05-windows/
    lesson.md
    steps/03-top-n-per-group/
      starter.sql
      solution.sql
      checks.js                only for "check: script"
      variables.json           any other file is passed to the plugin as step.extra
```

The number in a folder name only orders it; ids come from the name after it (`05-windows` → `windows`).

### `plugin.json`

```json
{
  "id": "sql",
  "version": "1.0.0",
  "format": 1,
  "title": "SQL (PostgreSQL)",
  "summary": "Joins, GROUP BY, window functions, indexes and EXPLAIN, transactions, JSONB.",
  "topics": ["sql", "postgresql", "mysql"],
  "runtime": {
    "kind": "wasm-sql",
    "seed": "seed.sql",
    "checkLib": "checks-lib.js",
    "timeoutMs": 20000
  },
  "offline": true,
  "phone": "read-and-predict",
  "project": "an interview round",
  "dependsOn": [],
  "recommends": [],
  "lessons": "lessons/",
  "questions": "questions.md",
  "license": "personal"
}
```

- `runtime.kind`: `none`, `wasm-sql`, `wasm-js`, `node` or `remote-emulator`.
- `runtime.lib` (wasm-js): the plugin's own library, one script QuickJS evaluates before checks. It defines `globalThis.playground = { check(step, code) }`, which returns `{ checks, output }`.
- `topics` match job descriptions and interview preps (the path by goal, readiness on the progress page, "Read in depth").
- The schemas are in `packages/playgrounds/src/format.ts` (zod).

### `lesson.md`

```markdown
---
id: windows
title: Window functions
order: 5
minutes: 28
interviewWeight: 3
topics: [sql, postgresql]
---

## step top-n-per-group
title: Top N per group
kind: code
lang: sql
check: result ordered
minutes: 5

### concept
…
### interview
The sentence to say in an interview.
### task
…
### hints
1. The weakest hint first.
2. A stronger one. Continuation lines are indented by three spaces.
```

- Step kinds: `read`, `predict` (choose the output; `### choices` and `answer:`), `code`, and later `files`, `test-writing`, `explain`, `project`.
- Sections are lowercase and exact (`### concept`), so a lesson's own `### Frames` heading stays part of the text. Optional lesson-level `## concept` and `## interview` come before the first step.
- A code step needs a starter, a solution, a check and at least one hint.
- `formerIds: [old-id]` keeps progress when a step is renamed. Progress is keyed by `lessonId/stepId`; each step has a `contentHash` (task, starter, solution, checks) for updates.

### Checks

Every check returns the same lines: `{ id, label, ok, expected?, got?, message?, info? }`.

- `check: result` / `result ordered` (wasm-sql): the result rows are compared with the solution's: column names, row count, then the rows (numbers as numbers).
- `check: script`: the step's `checks.js`, run in QuickJS after the learner's code:

  ```js
  export async function before(ctx) { /* optional: runs before the learner's code */ }
  export default async function check(ctx, t) {
    const rows = await ctx.q('SELECT id FROM t WHERE id = 3');
    t.ok(rows.length === 1, 'Row 3 is there', 'There is no row with id 3.');
  }
  ```

  `t` has `ok`, `pass`, `fail`, `equal`, `status`, `info` and `verdict({ ok, message })`. For wasm-sql, `ctx` has `q(sql, params)`, `db.exec(sql)`, `explain(query)`, `sql`, `statements`, `results`, `rolledBack` and `before`. Check scripts cannot `import`; shared helpers go in `runtime.checkLib`.
- `check: lib` (wasm-js): the plugin library's `playground.check(step, code)` decides.

## Adding or changing a plugin

1. Make the folder under `plugins/<id>/` (or convert one: `node scripts/playgrounds/convert-<id>.mjs`).
2. Add the id to `BUILT_IN` in `plugins/build.mjs`.
3. `pnpm --filter @offerpath/plugins build` loads it with the format checks and bundles it; a broken step fails the build with every problem listed.
4. `pnpm plugins:verify <id>` proves every solution passes and every starter fails, through the same engines the app runs. CI runs it for every plugin.

A plugin with `lib-src/index.js` gets it bundled by esbuild into its `runtime.lib` file at build time (GraphQL does this: the playground's own engine and checks, graphql-js, and small shims for graphql-yoga, `node:vm`, `node:util` and `Buffer` in `scripts/playgrounds/graphql-shims/`).

The two built-ins were converted from `interview-lab/playgrounds/` with `scripts/playgrounds/convert-sql.mjs` and `convert-graphql.mjs`; run them again after editing a playground. Plugin content is not formatted by Prettier (`.prettierignore`), so a converter run gives the same files.

## Data and API

The server keeps what the user installed, progress per step, review items and study days; plugin files, drafts and check output stay on the device. Rows are scoped by user id (`packages/database/prisma/schema.prisma`: `UserPlugin`, `StepProgress`, `ReviewItem`, `StudyDay`, and `UserPreferences.learnGoalMinutes`).

| Method | Path (`/api/v1`) | What |
|---|---|---|
| GET | `/playgrounds/summary?tz=` | Goal, today, streak, the last 35 days, progress, installed plugins, due review |
| PUT | `/playgrounds/goal` | `{ minutes }`: the daily goal |
| GET | `/playgrounds/installed` | Installed plugins; `null` until the user first installs or removes one (the built-ins count as installed) |
| POST / DELETE | `/playgrounds/installed/:pluginId` | Install, or remove (progress is kept) |
| GET | `/playgrounds/:pluginId/progress` | One plugin's step progress |
| POST | `/playgrounds/:pluginId/steps/:lessonId/:stepId/events` | `{ type: START\|CHECK\|HINT\|SOLUTION\|PASS, ms, failedChecks, contentHash, pluginVersion, tz, attempt }`: updates the step, the study day, the streak and (with PASS and `attempt: { failedRuns, hints, solution }`) spaced review in one call |
| POST | `/interview-preps/:id/lessons/:lessonId/read-in-depth` | `{ pluginId? }` → `{ pluginId, lessonId, name }` when a plugin teaches it, else the old `{ technologyId, name }` |

- The learning day has the same 06:00 boundary as the daily plan, in the device's zone (`tz`) or the server's.
- Time counts only while the page is visible and you typed, clicked or scrolled in the last two minutes; one event adds at most five minutes.
- The streak counts days the goal was met. One missed day a week (Monday to Sunday) is free and does not break it; today only counts once its goal is met. (`packages/playgrounds/src/loop/streak.ts`)

## Tests

- `packages/playgrounds`: the format and loader, compare messages, the QuickJS host (async host calls, virtual timers, a stopped loop, a promise that never resolves), both engines (PGlite for real), the worker runner (a killed worker, newest run wins), the streak.
- `apps/api`: `playgrounds.service.spec.ts` (events, time cap, goal and streak, the 06:00 boundary, install and remove).
- `packages/learn`: the step page (live checks, the gated solution, hints without code, the saved pass), home and plugin pages, and the tutor-policy check over every built-in hint.
- `apps/web/e2e`: Playwright (`pnpm --filter @offerpath/web e2e`): open a GraphQL lesson, type the solution, every check green, the pass saved; and the same for SQL on PGlite.
- `pnpm plugins:verify`: every built-in plugin, in CI.
