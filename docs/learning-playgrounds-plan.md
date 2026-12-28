# Learning playgrounds: plan

Status: approved 2026-12-24. Phases 1, 2 and 3 are built (see [`learn.md`](learn.md)), with the plugin library screen; missions became a plugin on 2026-12-28 (see "Progress" at the end). Decisions: build from scratch and wipe the old Learn later (Q1); dark by default for Learn only for now (Q3, the app-wide default is left for later); keep Offerpath personal but the plugin format open (Q4); a new **path by goal** (sections 2 and 6).

This plan replaces Offerpath's current Learn section with **playgrounds**: small hands-on lessons where you write real code and checks tell you at once if it works. Each playground is a **plugin** that you install only if you want to learn that topic. Offerpath's AI is built in as a tutor.

It starts from the seven playgrounds in `interview-lab/playgrounds/` that you used tonight before the Gravity interview, and that you found more helpful than Learn.

---

## 0. The recommendation in short

1. **Build a new Learn from scratch**, on one lesson format that all seven playgrounds can be converted to. Delete the old ForgeRoutine Learn (technologies, concepts, exercises, routines, recall, roadmap, skills) once the new one has shipped. Don't migrate its progress. Keep interview prep, mock interviews, live practice and missions.
2. **A plugin is mostly data**: lessons in Markdown, starter and solution files, and check scripts. The code that runs things (the *runners*) ships inside the app. That keeps plugins small, safe and easy to share later.
3. **Run learner code on the user's own machine.** Use WebAssembly in the app for SQL (PGlite) and GraphQL/JavaScript (QuickJS). Use a local Node *sidecar* (a helper process started by the desktop app) for REST, ORM, Testing, Next.js and AWS. Don't use StackBlitz WebContainers: they need a paid licence for commercial production use.
4. **First release: SQL and GraphQL as built-in plugins** on the desktop and web, in dark mode, with checks that run offline. Then add AI, the daily loop, the plugin manager with Node plugins, then Next.js and AWS, then the phone.
5. **The AI follows the tutor policy** (`packages/ai/src/agents/policy.ts`): graded hints, no code below SHOW_SOLUTION, and the solution behind the escalation gate. It runs through the PrepAiRouter (your desktop Claude, then your OpenAI key). This is a new exception to the "Claude only" rule, so you must decide it (section 10).

---

## 1. Why the change

**What Learn does today.** Learn is ForgeRoutine's learning side, moved into `packages/learn` and the API:

- technologies → AI-generated concepts → explainers, concept questions and exercises;
- a daily routine, spaced recall, a roadmap, skills and a coding score.

The content is written by AI one concept at a time (`modules/generation`, `curriculum.agent.ts`, `concept.agent.ts`). Exercises run in `packages/sandbox` on the server. The trouble: lessons are generic, they are written on demand, and the steps are long. There is a lot of reading before you do anything.

**What the playgrounds do better.** Every lesson in all seven has the same shape:

> concept → "say this in the interview" → task → starter → hint → solution → automatic checks

The checks give friendly "expected X, got Y" messages. Each playground also has a `verify` script that proves every solution passes and every starter fails, and an interview-questions page. The content is hand-checked, it is short, and you are typing code within a minute. That is the experience to keep.

**What differs between them** (the plan must unify this):

| Playground | Lessons | Lesson file | Checks | Runner |
|---|---|---|---|---|
| GraphQL (4200) | 31 | `lessons/NN-id.md`, `=== section` blocks, `kind: client/server` | `lessons/checks/{client,server,custom}.js`, keyed by lesson id; parses the query with graphql-js | `runner/child.js`, forked Node, 5 s |
| REST (4300) | 31 | folder per lesson: `lesson.md` (front matter), `starter.js`, `solution.js`, `checks.js` | named checks with supertest and `runner/assert.js` (`status`, `equal`, `json`) | forked Node + supertest, 5 s |
| SQL (4500) | 48 | many lessons per file, `# Lesson:` + `## Concept/Task/Starter/Hint/Solution`, `check: query ordered` | result compare (`engine/compare.js`) or a state check in `lessons/checks.js` | PGlite in a worker thread, killed after 10 s |
| ORM (4600) | 36 | JS arrays in `src/lessons/*.js` (`~` stands for a backtick) | `check(ctx)` per lesson | forked Node per ORM, SQLite copy, mongodb-memory-server |
| Next.js (4700) | 27 | `lib/lessons.ts` (TS objects); real files in `app/exercises/NN-*` | `checks/checks.mjs`: reads files and calls the dev server | `next dev` on 4700/4702 |
| Testing (4800) | 28 | folder: `lesson.md`, `meta.js`, `starter.test.ts`, `solution.test.ts`, `src/` | **mutants**: your tests must fail on hidden buggy versions | Vitest in `runs/<id>/`, up to 6 at once |
| AWS (4900) | 33 | JS arrays with HTML strings (`concept`, `say`, `task`) | `check: async (ctx, t) => t.ok(...)` against the emulator | forked Node, SDK v3, moto at `100.64.0.12:4566` |

There are 234 lessons in total, five lesson formats, four check styles and five runners.

---

## 2. The learning experience

The goal is **easy and not boring**. The rules:

- **Short steps.** One step is 2–6 minutes. A lesson is 3–6 steps. You never read more than one screen before you do something.
- **Instant feedback.** For WASM plugins, checks run by themselves about 0.7 s after you stop typing, the same as missions always did (now the `missions` plugin). Node plugins run when you press **Check** (Ctrl+Enter), because a run takes 1–5 s.
- **Learn by doing.** The concept text is short. The task is the lesson.
- **Mini projects.** Each plugin ends with a project made of 4–8 steps that build one thing. For example, GraphQL's `31-final-jobs-board`, or Testing's `24-final-rate-limiter`. Progress is saved after each step.
- **Streaks and a daily goal, for adults.** A daily goal in minutes (default 20) or steps. The streak counts days the goal was met, and it is shown as a small number, not a fire animation. **One free day a week**: a missed day doesn't break the streak (like missions: "no debt"). There are no points, levels or badges, except the mission medals that already exist.
- **Spaced review of weak spots.** A step goes into review when you failed its checks more than twice, opened a hint or the solution, or scored low on an explain-back. Review items come back after 1, 3, 7 and 21 days. Each one is a *fresh small variant* (another table, another field), not the same task again. Scheduling reuses `packages/shared/src/spaced-repetition.ts` (SM-2, the algorithm already behind `ReviewSchedule`).
- **Explain it back.** After a lesson, one question: "Explain to an interviewer why a LEFT JOIN keeps unmatched rows." You speak or type. Speech goes through the existing transcription (`POST /interview-preps/speech/transcribe`, your OpenAI key, with Win+H or the browser as fallback). The answer is graded with the same line-by-line `{quote, problem, better}` corrections as prep answers.
- **"Say this in the interview"** stays as its own block in every lesson, with a **Practise saying it** button.
- **A path by goal** (approved 2026-12-24). Besides plugin by plugin, Learn shows **one path across your installed plugins**, built from a goal: the skills in your next interview's job description, or skills you pick. Lessons whose topics match the goal come in the plugins' own order, grouped as *Foundations* (done), *Core for this job* (where you are), *Next up* and *Stretch* (after the interview). "I know this, test me" runs a step's checks first and counts it as done when they pass. With no interview coming, the path follows the skills you chose and the gaps in the jobs you match best. Lessons from plugins you don't have are shown with **Install**. (`/learn/path`, design `Path.dc.html`.)
- **Dark mode by default.** Learn opens dark unless you chose Light. This is one change in `packages/ui/src/theme.tsx`: the default preference becomes `dark` instead of `system` for new installs. The editors use CodeMirror's One Dark, as the playgrounds do (`@codemirror/theme-one-dark`). Pages are full width, following the UI rules.

### A learner's day

You open Offerpath at 23:30. **Today** shows the mission card first, as now. Under it is a new **Learn** card:

```
┌ Learn ──────────────────────────────────────────────────────────────────┐
│ 12 / 20 min today · streak 9 days (1 free day left this week)           │
│                                                                         │
│ ▶ Continue: SQL · Window functions · step 3 of 5        ~4 min          │
│ ↻ Review (3): GraphQL fragments · SQL LEFT JOIN · REST 409 vs 422       │
│ ★ For your Gravity interview (24 Dec): Prisma relations · not started   │
└─────────────────────────────────────────────────────────────────────────┘
```

You click **Continue**. Learn opens full width:

```
┌ Lessons ────────┬ Step 3/5: ROW_NUMBER per group ─────┬ Editor (dark) ────────┐
│ SQL             │ Concept (6 lines, one example)      │ SELECT ...            │
│ ✓ 1 Basics      │ Say this in the interview  [🎤]     │                       │
│ ✓ 2 Joins       │ Task: the latest order per customer │                       │
│ ● 5 Windows     │ Hint 1 · Hint 2 · Ask AI · Solution │───────────────────────│
│ ○ 6 Expressions │                                     │ ✗ Row count differs:  │
│ ...             │                                     │   expected 20, got 61 │
└─────────────────┴─────────────────────────────────────┴───────────────────────┘
```

### How one step flows

1. Read the short concept (or skip it: "I know this, test me").
2. Edit the starter. The checks run as you type. Each check is a line: ✓ green with its name, or ✗ red with "expected / got".
3. Stuck? **Hint 1** is the plugin's own hint (free and offline). **Explain this failure** asks the AI about the first red check. More rungs follow the tutor ladder (section 5).
4. All green → a short "why this works" note, and the solution can now be opened without the gate. Then **Explain it back** (optional, 1 minute, voice or text).
5. Next step. The day's counter moves.

Before a mini project, a **predict** step can come first: "What does this query return?" It is a multiple-choice or short answer, needs no runner, and works on the phone.

---

## 3. The plugin model

### 3.1 Words used here

- **Plugin**: one installable learning pack, such as `sql` or `graphql`.
- **Runner**: code shipped inside Offerpath that runs learner code for one kind of runtime: `wasm-sql`, `wasm-js`, `node`.
- **Step**: the smallest unit you finish. A lesson has steps.

### 3.2 Manifest (`plugin.json`)

```json
{
  "id": "sql",
  "version": "1.2.0",
  "format": 1,
  "title": "SQL with PostgreSQL",
  "summary": "Queries, joins, windows, indexes, transactions, on real Postgres.",
  "topics": ["postgresql", "sql", "mysql"],
  "runtime": { "kind": "wasm-sql", "engine": "pglite@0.6" },
  "offline": true,
  "phone": "read-and-predict",
  "size": { "download": 4100000, "installed": 9800000 },
  "dependsOn": [],
  "recommends": ["orm"],
  "data": { "seed": "data/seed.tar.gz" },
  "lessons": "lessons/",
  "questions": "questions.md",
  "license": "personal"
}
```

- `topics` match job descriptions and prep lessons (section 6).
- `runtime.kind` is one of `none`, `wasm-sql`, `wasm-js`, `node` or `remote-emulator`. A `node` plugin also names its dependency pack (`"deps": "deps-node22-win-x64.tar.gz"`) and its Node major version.
- `dependsOn` lists plugin ids that must be installed too. For example, `orm` depends on `sql` for the SQL basics it links to. Installing a plugin offers to install its dependencies. Nothing installs silently.
- `phone` says what works on the phone: `full`, `read-and-predict` or `none`.

### 3.3 One lesson format

Each lesson is a folder. All seven playgrounds can be converted into it:

```
lessons/05-windows/
  lesson.md        front matter + steps
  steps/03-row-number/
    starter.sql    (or starter.js / starter.test.ts / files/…)
    solution.sql
    checks.js      only for script checks
```

`lesson.md`:

```markdown
---
id: windows
title: Window functions
group: 3. Analysis
minutes: 18
interviewWeight: 3
---
## concept
…
## interview
"A window function computes over related rows without collapsing them…"
## step row-number
kind: code
check: result ordered
### task
The latest order per customer…
### hints
1. Number the orders per customer, newest first.
2. PARTITION BY customer_id, ORDER BY created_at DESC, then keep rn = 1.
## step say-it
kind: explain
prompt: Explain ROW_NUMBER vs RANK vs DENSE_RANK.
keyPoints: [ties, gaps, deterministic order]
```

**Step kinds:**

| Kind | What you do | Runner needed |
|---|---|---|
| `read` | Read and press Done | none |
| `predict` | Choose or type what the code will output | none |
| `code` | Edit one buffer until the checks pass | the plugin's |
| `files` | Edit real files in a project folder (Next.js), in-app or in VS Code | `node` |
| `test-writing` | Write tests that catch hidden mutants (Testing) | `node` |
| `explain` | Explain it back, spoken or typed; graded by AI | none (AI) |
| `project` | A group of `code`/`files` steps that build one thing | the plugin's |

The `hints` list is ordered from weakest to strongest. In the old formats, `hint` is a single text; it becomes hint 1.

### 3.4 Checks

There are three kinds. All of them return the same result shape:

```ts
{ id, label, ok, expected?, got?, message?, info? }
```

1. **Declarative checks** are written in the front matter and run by the runner. No plugin code runs:
   - `result [ordered]`: compare the result rows with the solution's, using SQL's `engine/compare.js` (numbers as numbers, column names, row counts);
   - `graphql-response`: run the learner's operation against the plugin's schema and compare with the solution's response;
   - `http`: a list of requests and expected status codes and bodies (REST's `demo` blocks become these).
2. **Script checks** (`checks.js`) use one small API taken from the AWS playground, which was the clearest:

   ```js
   export default async function check(ctx, t) {
     t.ok(cond, 'passed label', 'friendly fail message');
   }
   ```

   `ctx` gives what the runner offers: `ctx.result`, `ctx.logs`, `ctx.code` (comments removed), `ctx.q(sql)` for SQL, `ctx.api` (supertest) for REST, `ctx.aws` clients, `ctx.read(file)` and `ctx.fetch(path)` for Next.js. REST's `assert.js` helpers (`status`, `equal`, `json`) become `t.status`, `t.equal` and `t.json`, with the same messages.
3. **Mutant checks** (Testing): `mutants: [{ file, find, replace, message }]` stays exactly as `meta.js` has it. Plus `requires` patterns.

**Where check code runs.** Check code from a plugin always runs **inside the same sandbox as the learner's code**, never in the app's page. That matters for two reasons:

- the desktop's CSP (`script-src 'self' 'wasm-unsafe-eval'`) forbids `eval` in the WebView;
- a plugin from outside the built-in catalogue must not reach the app's session token.

So for `wasm-js`, checks run in the QuickJS worker. For `node`, they run in the child process. For `wasm-sql`, script checks run in QuickJS with a `q()` bridge to PGlite.

### 3.5 Where plugins come from

| Source | What | When |
|---|---|---|
| **Built-in catalogue** | Plugins in the repo at `plugins/<id>/`, bundled into the desktop and web builds | Phase 1 (SQL, GraphQL) |
| **Registry** | `GET /api/v1/playgrounds/catalogue` on the Offerpath API. The plugin `.tgz` files are served like the installer (`modules/downloads`), each with a sha256 | Phase 4 |
| **Local folder** | Settings → Learn → "Load a plugin from a folder" (desktop only). For writing your own plugins, with hot reload | Phase 4 |

### 3.6 Install, update, uninstall

- **Install** downloads the `.tgz`, checks its sha256, and unpacks it to `%APPDATA%/Offerpath/playgrounds/<id>/<version>/` on the desktop (IndexedDB on the web). A `node` plugin also unpacks its prebuilt dependency pack, so there is no `npm install` on your machine. Then the API records it (`POST /playgrounds/installed`).
- **Update**: the catalogue shows a newer version. Updating keeps the old folder until the new one has unpacked, then removes it.
- **Uninstall** deletes the folder and the drafts, but **keeps your progress** on the server, so reinstalling brings it back. "Delete progress too" is a separate, confirmed button.

### 3.7 Versioning: progress survives updates

- A plugin follows semver. Each step has a stable `id` (`windows/row-number`), not a number, and progress is keyed by `pluginId + stepId`.
- Each step also has a `contentHash` (task + checks). When an update changes a step you already passed:
  - a **small change** (typo, wording) keeps "passed";
  - a **changed check** keeps "passed" but sends the step to review once, marked "updated".
- A renamed step lists its old id in `formerIds: [...]`, like the "List again keeps your progress" rules in interview prep.
- A removed step keeps its history, and its progress no longer counts toward the plugin's percentage.

### 3.8 The seven playgrounds become the first plugins

A converter per playground (`scripts/playgrounds/convert-<id>.mjs`) reads the old files and writes `plugins/<id>/`. It runs once; after that, plugins are edited in the new format. The old `verify` logic becomes one shared command, `pnpm plugins:verify [id]`. It checks that:

- every solution passes;
- every starter fails;
- every mutant's search text exists exactly once and is killed by the solution;
- every hint ladder has at least one rung.

`pnpm check` runs it, so CI fails when a plugin breaks.

| Plugin | Conversion notes |
|---|---|
| `sql` | Split the multi-lesson files. `check: query ordered` becomes `result ordered`. `lessons/checks.js` becomes script checks. Keep the seed tarball (`data/seed-*.tar.gz`) |
| `graphql` | `=== section` maps 1:1. `kind: client` → declarative `graphql-response`; `server` → script checks run in QuickJS with graphql-js preloaded |
| `rest` | Already folder-per-lesson. `checks.js` → script checks; `demo` → `http` |
| `orm` | Turn the JS arrays into folders; `~` back to backticks. Checks keep `ctx.queries` (the SQL each ORM sent) |
| `testing` | `meta.js` → front matter + `mutants`; `src/` stays as the code under test |
| `nextjs` | `lib/lessons.ts` → `lesson.md`; `app/exercises/NN-*` → the plugin's `files/` template; `solutions/` stays; `checks/checks.mjs` → script checks with `ctx.read` and `ctx.fetch` |
| `aws` | Turn HTML strings into Markdown; `check(ctx, t)` is already the target API |
| `missions` | The existing missions (`features/mission/missions.ts`) become a built-in `wasm-js` plugin, with medals kept |

---

## 4. Where learner code runs

### 4.1 The options

| Option | What it is | Good | Bad | Licence |
|---|---|---|---|---|
| **PGlite** (WASM) | Real Postgres compiled to WebAssembly, in a Web Worker | Real Postgres, offline, already used by the SQL playground, works in WebView2 and browsers. The CSP already allows `wasm-unsafe-eval` | ~3 MB download plus seed data. A long query must be stopped by killing the worker (the playground already does this) | Apache-2.0 / PostgreSQL (not re-checked today) |
| **sql.js** (WASM) | SQLite in WASM | Small | SQLite, not Postgres; only useful for ORM basics on the phone or web | MIT |
| **graphql-js** in QuickJS | The reference GraphQL engine, loaded into the QuickJS sandbox | Offline; resolver code is sandboxed | Slower than V8; no `fetch` | MIT |
| **QuickJS** (WASM) | A small JS engine, already used by missions (`quickjs-emscripten-core`) | Proven in Offerpath, no network, cuts off endless loops | No Node APIs (`http`, `fs`), so no Express or Prisma | MIT |
| **esbuild-wasm** | Transpiles TS to JS in the browser | Lets TS lessons run in QuickJS | ~10 MB | MIT |
| **Pyodide** | Python in WASM | For a future Python plugin | ~10 MB+; no plugin needs it now | MPL-2.0 |
| **StackBlitz WebContainers** | Node.js inside the browser | Would run Express and Vitest in the page | **A commercial licence is needed for production use in a for-profit setting**; free only for prototypes (webcontainers.io/enterprise). Needs cross-origin isolation headers and loads from StackBlitz servers, so it is not offline (whether it works in Tauri's WebView2 is not checked) | Proprietary |
| **Local Node sidecar** | A Node process the desktop starts, as the playgrounds' `fork()` runners do now | Runs everything the playgrounds run today: Express, Vitest, Prisma, Next.js, AWS SDK | Desktop only; bundling Node adds ~30–40 MB once (Node download size, not measured for this build); native modules (`better-sqlite3`, Prisma engines) must be prebuilt per OS | MIT (Node) |
| **Server sandbox** (`packages/sandbox` + `apps/sandbox`) | ForgeRoutine's runner, already in Offerpath: a child process per run, timeout, memory and output caps | Works from the phone and the web | Network isolation "not done" and filesystem isolation is Linux/macOS only (forge-routine `docs/code-execution.md`); no npm packages in the harness today; uses the shared server's CPU | Own code |
| **Remote emulator** (moto) | An AWS emulator in Docker | Real SDK calls, no AWS bill | Needs a network path (Tailscale to `100.64.0.12:4566` today) | Apache-2.0 |

### 4.2 Recommendation

```
 Desktop (Tauri, WebView2)                      Web app            Phone (Flutter)
 ┌─────────────────────────────────────────┐    ┌──────────────┐   ┌───────────────────┐
 │ Learn UI (packages/learn)               │    │ same UI      │   │ read, predict,    │
 │  ├─ Worker: PGlite        (wasm-sql)    │    │ wasm-sql ✓   │   │ explain (voice),  │
 │  ├─ Worker: QuickJS (+graphql-js)       │    │ wasm-js  ✓   │   │ review cards,     │
 │  └─ Tauri command → Node sidecar ───────┼─┐  │ node     ✗   │   │ AI tutor          │
 └─────────────────────────────────────────┘ │  └──────────────┘   │ (code: phase 7,   │
   Node sidecar: one child process per run,  │                     │  SQL/GraphQL via  │
   127.0.0.1 only, timeout, memory cap ──────┘── moto (AWS) ──────▶│  server sandbox)  │
                                                                    └───────────────────┘
```

| Plugin | Runner | Offline | Web app | Phone |
|---|---|---|---|---|
| sql | wasm-sql | yes | yes | read + predict (code in phase 7) |
| graphql | wasm-js (graphql-js in QuickJS) | yes | yes | read + predict (code in phase 7) |
| missions | wasm-js | yes | yes | read |
| rest | node | yes | no | read + predict |
| orm | node (SQLite copy; Mongo via mongodb-memory-server) | yes, after the first `mongod` download | no | read + predict |
| testing | node (Vitest) | yes | no | read + predict |
| nextjs | node (`next dev` on a free port) | yes | no | read |
| aws | node + remote emulator | **no**, needs the emulator | no | read |

**Node sidecar details:**

- The desktop downloads a pinned Node build the first time you install a `node` plugin. It is treated as a hidden dependency plugin, `runtime-node22`, so it is not inside the installer.
- The Rust side gets one Tauri command, `playground_run { pluginId, stepId, files, mode }`, in `apps/desktop/src-tauri/src/commands.rs`. It spawns `node runner.mjs` with a minimal environment, `--max-old-space-size=256`, the plugin's timeout (5–60 s), and a Windows Job Object so child processes die with it.
- The sidecar is completely separate from the hunt: no dispatcher, no Chrome, no Claude, and approval gating is untouched.
- Next.js steps keep a long-running `next dev` per plugin, started on first use and stopped after 15 idle minutes.

**AWS:** the plugin has one setting, the emulator endpoint. It defaults to `http://100.64.0.12:4566`, and **Use local Docker** runs `motoserver/moto` on `127.0.0.1:4566`. Before each check run, the runner resets the lesson's resources (the playground already names buckets per lesson). The "Can't reach the AWS emulator … is Tailscale connected?" message stays.

**Server sandbox:** keep `apps/sandbox`, but only for phase 7's phone code steps (SQL in PGlite-on-Node, GraphQL client queries). It is not needed for desktop or web.

---

## 5. Offerpath AI in the playgrounds

All of it follows the binding tutor policy (`packages/ai/src/agents/policy.ts` and its regression tests): the hint ladder, `checkEscalationGate`, `shouldIntervene`, and `enforceNoCode`/`stripCodeBlocks` on every answer below SHOW_SOLUTION.

| Feature | How | Rung / gate |
|---|---|---|
| Plugin hints 1..n | Static text from `lesson.md`; no AI, offline | Like SMALL_HINT/HINT; using one counts as a "prior hint" for the gate |
| **Explain this failure** | `tutorAgent` with `lastError` = the failed check's expected/got, plus your code and the task | EXPLAIN_ERROR, then HINT; no code |
| **More hints** | The next rung of `HINT_LADDER`: CONCEPT_REMINDER → SMALL_HINT → DEBUGGING_QUESTION → HINT → SHOW_APPROACH | Same as exercises today |
| **Show solution** | The plugin's own `solution` file; no AI needed | `checkEscalationGate`: one lower rung, or 10 minutes, or confirm. Free after you pass |
| **Review my code** | A new `code-review` call that returns `{quote, problem, better}` lines, like the prep grader. Allowed after the checks pass, or when asked | `better` is prose only, and `enforceNoCode` applies. After a pass, it links to the official solution instead of writing code |
| **Ask about this lesson** | The existing assistant panel (`OfferpathAssistant.tsx`): the lesson page describes itself with `useAssistantScreen('lesson', text)`, giving the concept, task, your code and the failed checks | It teaches and does not write your answer (the assistant's rule); `enforceNoCode` is added for lesson pages |
| **Extra exercises on weak spots** | A new `playground-exercise` agent writes a variant of a weak step (new data, same idea), with a starter, solution and checks in the declarative or script format | The generated solution must pass and the starter must fail **in the runner** before it is shown, just like `verify`. If not, it is dropped. Generated overnight with the pre-generation (`pregeneration.service.ts`), so review rarely waits |
| **Explain-back grading** | `answerGradeSchema` (prep's grader), with `keyPoints` from the step | Prose only |
| **Voice tutor mode** | Turn-based: you speak → transcribe (existing endpoint) → tutor reply → read aloud with the system voice (`speechSynthesis`; nothing in `packages/learn` uses it yet). It asks you questions about the lesson, like a calm interviewer | Same rungs; no code spoken. It is not the Realtime live-practice path, which stays OpenAI-only for its own reason |

Blind mode and interview-style steps (`kind: project` with `blind: true`) have **no AI**, as the policy says.

**Routing.** Playground AI calls go through `UserAiRouter.run(userId, call)`: Claude on your desktop first, then your own OpenAI key. The router moved from `modules/interview-prep/application/` (where it was `PrepAiRouter`) to `modules/ai/` as `UserAiRouter`, since several features use it. Every call is still recorded in `ai_interactions`. This needs your decision and a CLAUDE.md update (section 10, Q2).

**Cost.**

- Claude on the desktop costs nothing extra, but it shares your subscription's limits with hunts. Learning jobs keep their own small concurrency cap.
- On the OpenAI key, a hint or failure explanation is about 1–3k tokens with the small model. Grading uses the larger model, as prep does. Exact prices are not checked.
- A daily cap in Settings → AI ("at most N playground AI calls a day on the OpenAI key", default 40) protects the key.

**Offline.**

- Checks, plugin hints, solutions, predict steps and review of existing items all work with no AI and, for WASM plugins, with no network at all.
- AI buttons show the existing offline notice (`AiOfflineNotice`). The job waits and you get a notification, as today.

---

## 6. Links to the rest of Offerpath

| From | What happens | Where in code |
|---|---|---|
| **Interview prep** | The prep page gets a **Practise hands-on** strip: plugins whose `topics` match the job description's skills, marked installed or not, with one-click install. "Learn first" lessons show the matching plugin lessons | `LearnFirst.tsx`; match by topic in the API (reuse `matchTechnologies`, pointed at plugin topics) |
| **Read in depth** | Opens the matching **plugin lesson** (installing the plugin if needed), instead of adding a technology | `InterviewPrepService.readInDepth` returns `{ pluginId, lessonId }`; `useReadInDepth` navigates to `/learn/$pluginId/$lessonId` |
| **Assistant (Ctrl+J)** | A new action, `START_LESSON { pluginId, lessonId? }` ("teach me GraphQL fragments"). `ADD_TO_TODAY` can add a plugin lesson | `assistant.agent.ts` action list; `AssistantService.run` checks the plugin is installed |
| **Today / missions** | The Learn card (section 2) chooses: continue, then due review, then lessons tied to the next interview (by date), then the next lesson. Missions stay first | `today.service.ts`, `TodayPage.tsx` |
| **Path by goal** | The goal (the next interview's job skills, or skills the user picks) is matched to plugin lesson `topics`; the path lists matching lessons across plugins in each plugin's order, marks done / in progress / not installed, and feeds Today's "next lesson" and the progress page's readiness by job skills | `/learn/path`; matching in `packages/playgrounds` |
| **Hunt → Learn** | The skill gaps from best-match jobs (`today/domain/skill-gaps.ts`) suggest plugins instead of catalogue technologies | `skill-gaps.ts` catalogue becomes the plugin catalogue |
| **Calendar** | "Remind me to revise GraphQL" can link to the plugin's review | `ADD_EVENT` with a link |
| **Phone** | Learn tab: Continue (read and predict steps), Review cards, Explain-back by voice, Ask the tutor, and the plugin's interview questions | `apps/mobile/lib/learn/` |

---

## 7. Replacing the current Learn: wipe, don't migrate

**Recommendation: wipe.** You said the old learning system and its progress may go. The old model (AI-generated concepts per technology, skills, coding score) and the new one (hand-checked plugin steps) don't map onto each other well. A migration would add code and bugs to keep data you don't use. What is worth keeping is already outside Learn.

**Keep (not part of the wipe):**

- interview prep: `InterviewPrep`, `InterviewPrepLesson`, `InterviewPrepQuestion`, `InterviewPrepLink` and their pages;
- mock interviews (`MockInterview*`) and live practice (`LivePractice*`);
- the assistant (`AssistantMessage`), calendar, portfolio, `Goal`, `DailyPlan`, `AiJob`, `AiInteraction`, `TokenUsageDaily` and `AiFallbackKey`;
- missions, which become a plugin, keeping their `localStorage` progress (`offerpath.missions.v1`).

**Delete, after the new Learn has shipped (phase 8).**

*Prisma models* (in `packages/database/prisma/schema.prisma`):

- `Technology`, `UserTechnology`, `CurriculumVersion`, `Concept`, `ConceptPrerequisite`;
- `Skill`, `SkillEvent`, `ProgressSnapshot`;
- `Exercise`, `ProjectStep`, `ExerciseTestCase`, `ExerciseAttempt`, `CodeSubmission`, `ExecutionResult`, `CodeEvaluation`, `HintRequest`;
- `Routine`, `RoutineItem`, `LearningSession`, `ReviewSchedule`;
- `ConceptExplainer`, `ConceptChatMessage`, `ConceptQuestion`, `ConceptQuestionAnswer`, `PracticeAssignment`;
- `Roadmap`, `RoadmapPhase`, `RoadmapItem`, `GenerationJob`;
- `Interview`, `InterviewQuestion`, `InterviewAnswer`, `InterviewEvaluation` (ForgeRoutine's concept-based mock interviews; the prep mock interviews replace them; see Q6);
- the enums that only these use.

*API modules* (`apps/api/src/modules/`): `technologies`, `concepts`, `curriculum`, `exercises`, `submissions`, `routines`, `recall`, `roadmap`, `skills`, `sessions`, `generation`, `challenges`, `projects`, `progress`, `interviews`, `onboarding`. Also the learning parts of `today`.

*Other packages*:

- `packages/curriculum` (the seed catalogue, graph and roadmap);
- `packages/terminal` (the terminal challenges), unless a later plugin wants it;
- `packages/sandbox` and `apps/sandbox` stay only if Q5 says yes;
- agents in `packages/ai`: `curriculum`, `concept`, `exercise`, `practice-set`, `project`, `engineering`, `evaluator`, `debugger`, `question`, `interviewer`.
- `tutor.agent.ts` and `policy.ts` **stay**: the new Learn uses them.

*Desktop and web routes* (`apps/desktop/src/router.tsx`, and the same in `apps/web`): `/roadmap`, `/learn`, `/learn/$technologyId`, `/concept/$conceptId`, `/practice`, `/exercise/$exerciseId`, `/project/$exerciseId`, `/challenge/$exerciseId`, `/recall`, `/interviews`, `/interviews/$interviewId`, `/progress`, `/onboarding`.

*Pages in `packages/learn/src/features/`*: `technologies`, `concepts`, `exercise`, `practice`, `recall`, `routine`, `roadmap`, `challenges`, `project`, `interview` (the old guide), `progress` and `onboarding`, plus their queries in `lib/queries.ts` and `useLearningSession.ts`.

*Mobile* (`apps/mobile/lib/learn/`): `routine_page.dart`, `recall.dart`, `technology_concepts_page.dart`, `concept_page.dart`, `reading_page.dart`, `interview_page.dart`, `interview_session_page.dart`, `progress_page.dart` and `state/learning_controller.dart`. The mobile Learn tabs become: Learn, Review, Interview prep, Live practice.

**Things that point into the old Learn and must be rewired first:**

- `today` (uses `routines`, `concepts`, `technologies`, `generation`);
- `assistant` (`ADD_TO_TODAY` uses `routines`);
- `interview-prep` `readInDepth` (uses `technologies`);
- `progress` and `interviews` (use `skills`);
- `skill-gaps.ts` (the technology catalogue);
- Settings → "Goal & learning" (`LearningSettings`, `GoalEditor`).

Whether the hunt's resume generator reads verified skills (plan.md: "Learn → Hunt") was **not checked**: `crates/offerpath-core` showed no use in a quick search, but confirm before deleting `Skill`.

**Side by side until ready:**

- The new Learn lives at `/learn` as **Learn (new)**, behind a desktop setting that is on by default from phase 1.
- The old pages move to `/learn-classic` and stay in the sidebar under "More" until phase 8.
- Today shows only the new Learn card from phase 3.
- Phase 8 drops the tables in one migration (`prisma migrate deploy` on the server, after a Neon branch backup).

---

## 8. Data model and API

### New Prisma models

```prisma
model PlaygroundPlugin {        // the registry: one row per published version
  id        String   @id          // "sql@1.2.0"
  pluginId  String                // "sql"
  version   String
  manifest  Json
  sha256    String
  size      Int
  builtIn   Boolean  @default(false)
  createdAt DateTime @default(now())
  @@unique([pluginId, version])
  @@map("playground_plugins")
}

model UserPlugin {              // what this user installed, on which devices
  id          String   @id @default(cuid())
  userId      String
  pluginId    String
  version     String
  devices     String[] @default([])  // device ids where it is unpacked
  installedAt DateTime @default(now())
  removedAt   DateTime?              // uninstall keeps progress
  @@unique([userId, pluginId])
  @@map("user_plugins")
}

model StepProgress {            // one row per user and step
  id            String    @id @default(cuid())
  userId        String
  pluginId      String
  stepId        String              // "windows/row-number"
  status        String              // STARTED | PASSED
  contentHash   String
  pluginVersion String
  attempts      Int       @default(0)
  hintsUsed     Int       @default(0)
  solutionSeen  Boolean   @default(false)
  firstPassedAt DateTime?
  lastAt        DateTime  @default(now())
  @@unique([userId, pluginId, stepId])
  @@index([userId, lastAt])
  @@map("step_progress")
}

model ReviewItem {              // spaced review (SM-2 from packages/shared)
  id           String   @id @default(cuid())
  userId       String
  pluginId     String
  stepId       String
  reason       String             // FAILED | HINT | SOLUTION | EXPLAIN_LOW | UPDATED
  variant      Json?              // AI-made variant, verified in the runner
  easeFactor   Float    @default(2.5)
  intervalDays Int      @default(0)
  repetitions  Int      @default(0)
  dueAt        DateTime @default(now())
  @@unique([userId, pluginId, stepId])
  @@index([userId, dueAt])
  @@map("review_items")
}

model ExplainBack {             // explain-it-back answers and grades
  id        String   @id @default(cuid())
  userId    String
  pluginId  String
  stepId    String
  answer    String
  spoken    Boolean
  grade     Json                 // score, {quote, problem, better}[], stronger answer
  createdAt DateTime @default(now())
  @@index([userId, pluginId])
  @@map("explain_backs")
}

model StudyDay {                // streak and daily goal
  userId  String
  date    DateTime @db.Date      // same 06:00 boundary as DailyPlan
  minutes Int      @default(0)
  steps   Int      @default(0)
  goalMet Boolean  @default(false)
  @@id([userId, date])
  @@map("study_days")
}
```

The daily goal is one field on `UserPreferences` (`learnGoalMinutes`, default 20).

### Endpoints (`apps/api/src/modules/playgrounds/`)

| Method | Path | What |
|---|---|---|
| GET | `/v1/playgrounds/catalogue` | Plugins and latest versions, matched to your target roles |
| GET | `/v1/playgrounds/catalogue/:id/:version/file` | The `.tgz` (and the node dependency pack per OS) |
| GET/POST/DELETE | `/v1/playgrounds/installed` | Your installed plugins |
| GET | `/v1/playgrounds/:pluginId/progress` | Step progress for one plugin |
| POST | `/v1/playgrounds/:pluginId/steps/:stepId/events` | `{ type: START\|CHECK\|HINT\|SOLUTION\|PASS, ms, failedChecks }`: updates progress, review and the study day in one call |
| GET | `/v1/playgrounds/review/due` | Due review items |
| POST | `/v1/playgrounds/:pluginId/steps/:stepId/tutor` | `{ kind, code, failedCheck }` → the tutor, through the router |
| POST | `/v1/playgrounds/:pluginId/steps/:stepId/review-code` | `{ code }` → `{ lines: {quote, problem, better}[] }` |
| POST | `/v1/playgrounds/:pluginId/steps/:stepId/explain` | `{ answer, spoken }` → grade |
| GET | `/v1/playgrounds/today` | The Learn card for Today |
| POST | `/v1/playgrounds/recommend` | `{ prepId }` or `{ skills[] }` → plugins and lessons |

### What syncs and what stays local

| Data | Where |
|---|---|
| Installed list, step progress, review, explain-backs, study days | Server (so the phone and web see them) |
| Unpacked plugin files, Node runtime, dependency packs | Device only |
| Code drafts (what you typed but didn't pass) | Device only (app data / IndexedDB). The last passing code per step goes to the server with PASS, for review-my-code and the phone |
| Check output and logs | Device only; only failed check ids go to the server |

---

## 9. Phased delivery

Every phase ships with `pnpm release`, passes `pnpm check`, and leaves the app working. The efforts are rough working days for you with Claude.

| # | Phase | What ships | Effort | Tests |
|---|---|---|---|---|
| 1 | **SQL + GraphQL, built in** | New `packages/playgrounds` (format, Zod schema for manifest and lessons, loader, check result type); `plugins/sql` and `plugins/graphql` converted; `wasm-sql` (PGlite worker) and `wasm-js` (QuickJS + graphql-js) runners; new Learn page (lesson list, step view, CodeMirror One Dark, live checks, plugin hints, gated solution); `StepProgress` + `StudyDay` + the events endpoint; Learn dark by default; old Learn moved to `/learn-classic` | 7–9 | `pnpm plugins:verify sql graphql` in CI; runner unit tests (timeouts, killed worker, compare messages); page tests like `pages.test.tsx`; the first Playwright e2e on `apps/web` (no e2e suite exists today): open lesson → type solution → all green → progress saved |
| 2 | **AI in the playgrounds** | Explain this failure, ladder hints, review-my-code, Ask about this lesson, explain-back with voice; router moved to `modules/ai` as `UserAiRouter`; daily OpenAI cap | 4–5 | `policy.test.ts` and `prompt-regression.test.ts` extended to the new prompts (adversarial "just give me the code"); API tests with a fake desktop and a fake OpenAI provider |
| 3 | **Daily loop** | Learn card on Today, streak with a free day, `ReviewItem` + review page, predict steps, missions as a plugin, Read in depth → plugin lesson, `START_LESSON` assistant action | 4–5 | `today.service.spec.ts` cases; review scheduling unit tests; assistant spec for `START_LESSON`; e2e: fail twice → item due tomorrow |
| 4 | **Plugin manager + Node** | Catalogue/registry endpoints, install/update/uninstall UI, local-folder plugins, `runtime-node22`, the Tauri `playground_run` command and Node runner; `rest`, `testing`, `orm` plugins | 8–10 | `plugins:verify rest testing orm` on Windows (CI runner, not checked if one exists); install/uninstall tests (sha mismatch refused, progress kept); a Rust test that a run past its timeout is killed |
| 5 | **Next.js + AWS** | `files` steps with a project folder (in-app editor or **Open in VS Code**), managed `next dev`; `aws` with the emulator setting and local-Docker option | 5–6 | `plugins:verify nextjs` (ports 4710/4712, as today); `plugins:verify aws` runs only where the emulator is reachable, otherwise skipped with a clear note |
| 6 | **Interview links + AI exercises** | Prep "Practise hands-on" strip and one-click install; skill gaps → plugins; overnight AI variants for review, verified in the runner | 4 | Prep tests (`interview-prep.test.tsx`); a variant whose solution fails is dropped (unit test) |
| 7 | **Phone** | Flutter Learn: continue (read and predict), review cards, explain-back by voice, tutor, interview questions; optional typed SQL/GraphQL steps through the server sandbox (Q5) | 5–6 | Flutter widget tests; a real-phone check as in plan.md phase 5 |
| 8 | **Remove the old Learn** | Delete the models, modules, routes and pages in section 7; one migration | 3 | Full `pnpm check`; API boot test; a Neon branch backup before `migrate deploy` |

Total: about 40–48 days. **Phase 1 alone already gives you tonight's experience inside Offerpath.**

### Risks

| Risk | What to do |
|---|---|
| PGlite or QuickJS is slow or heavy in WebView2 | Load PGlite only when the SQL plugin opens; keep one warm worker; show the "first run is slower" note the playground already has |
| Native modules (Prisma engines, `better-sqlite3`, `mongod`) per OS | Build dependency packs per OS in CI; Windows x64 first, since that is your desktop |
| Node sidecar runs plugin code with your user's rights | Built-in and your own folder plugins only, until Q4; sha256 on every pack; minimal env; no tokens passed |
| AI-written variants are wrong | Never shown unless the runner proves solution passes and starter fails |
| Tutor policy drift in new prompts | New prompts go through `enforceNoCode` and the regression tests; a review-my-code test with adversarial input |
| The AWS emulator is unreachable away from Tailscale | Local Docker option; clear message; AWS steps don't count against the streak when the emulator is offline |
| Scope: 234 lessons to convert | Converters are mechanical; `verify` proves each one; convert by plugin, not all at once |
| Deleting the old Learn breaks Today, the assistant or prep | Rewire first (phases 3 and 6), delete last (phase 8) |

---

## 10. Open decisions

1. **Wipe or migrate the old Learn?** Recommended: **wipe** in phase 8, after the new Learn ships. Old concepts, routines, recall, skills, coding score and old mock interviews are lost; interview prep is kept.
2. **May playground AI use your OpenAI key when the desktop is off** (extending the PrepAiRouter exception in CLAUDE.md, as for the assistant)? Recommended: **yes**, with a daily cap, so you can study on the go. CLAUDE.md gets a line for it.
3. **Default theme**: dark for the whole app, or only for Learn? Recommended: **dark for the whole app** for new installs; your saved choice wins.
4. **"Best learning path for anyone":** Offerpath is personal today, only for your own growth, with no team or multi-person features. Does "anyone" mean sharing plugins publicly, or other users using Offerpath someday? Recommended: **keep it personal for now.** Make the plugin format open (plain files, a documented manifest, `verify` as the quality bar), so plugins can be shared later. Then a public registry, plugin signing and running untrusted check code only in QuickJS or the server sandbox become their own project. Note: public use would also make WebContainers' commercial licence and the OpenAI-key cost model questions again.
5. **Keep the server sandbox** (`apps/sandbox`, `packages/sandbox`) for phone code steps? Recommended: **keep it, but use it only in phase 7**, for SQL and GraphQL. Drop it if phone coding turns out unused after a month.
6. **Delete ForgeRoutine's old mock interviews** (`/interviews`, the `Interview*` models), which are separate from prep mock interviews? Recommended: **delete**; prep mock interviews and live practice cover them.
7. **Node runtime: download a pinned Node, or use the Node already on your PC?** Recommended: **a pinned download**, so plugins behave the same on every machine; a setting can point to your own Node.
8. **Where does the AWS emulator live?** Recommended: **keep the office-server moto** as the default (it works today over Tailscale), with local Docker as the fallback.
9. **Next.js: in-app editor or VS Code?** Recommended: **both**. The step view has an editor, and **Open in VS Code** opens the project folder, which is how you liked it tonight.
10. **Streak rules**: a 20-minute daily goal and one free day a week? Recommended: **yes**, both editable in Settings.
11. **Should the old `interview-lab/playgrounds` keep running after conversion?** Recommended: **freeze them** once each plugin passes `verify` in Offerpath; don't edit two copies.

---

## Progress

Built on 2026-12-24 (details in [`learn.md`](learn.md)):

- **Phase 1, done.** `packages/playgrounds` (format, zod schemas, loader, check result type, the `wasm-sql` and `wasm-js` engines and their worker runners); `plugins/sql` (13 lessons, 48 steps) and `plugins/graphql` (8 lessons, 31 steps), converted by `scripts/playgrounds/convert-*.mjs`; the new Learn (home, plugin, step view with CodeMirror One Dark, live checks, plugin hints through `enforceNoCode`, the solution behind `checkEscalationGate`); `StepProgress`, `StudyDay` and the events endpoint; Learn dark by default; the old Learn at `/learn-classic`; `pnpm plugins:verify` in CI; the first Playwright e2e on `apps/web`.
- **The plugin library screen (from phase 4), done**: install and remove for the built-in plugins, "Works offline" badges and a details panel, from the manifests. No registry or remote plugins yet.
- **Phase 3, mostly done**: the Today Learn card and the routine order (mission, unfinished, due review, next interview, next lesson, filling the 20-minute goal); the streak with one free day a week; spaced review (`ReviewItem`, SM-2 from `packages/shared`); the path by goal and by plugin; the progress page; "Read in depth" opening the matching plugin lesson; the assistant's `START_LESSON`. **Left from phase 3**: fresh review *variants* (no plugin ships them yet; `ReviewItem.variant` is the seam), "I know this, test me", missions as a plugin, `ADD_TO_TODAY` for a plugin lesson, and the e2e "fail twice → due tomorrow".
- **Phase 4, mostly done** (2026-12-24): the Node helper (`crates/offerpath-playgrounds`, `packages/playgrounds/node-helper`): the pinned Node download (Q7: a pinned download, sha256 checked), one helper process with a child per run, time limits, V8 and Job Object memory caps, a clean stop (idle, on quit, on request), Tauri commands; dependency packs per plugin built by `build-packs.mjs` with real sizes in `plugins/packs.json`; the registry (`GET /playgrounds/catalogue`, `/playgrounds/files/:name`, `registry.json` from `build-registry.mjs`); install, update and remove with progress kept (renames, UPDATED review); the library with "Desktop helper" badges and pack sizes; `rest` (31 steps), `testing` (28) and `orm` (36) converted, verified in the helper (mutants included) and in CI; on the web, Node lessons to read with "Open in the desktop app to run code". **Left from phase 4**: publishing the registry and packs to the server (a deploy step, in `learn.md`), packs for macOS and Linux and their process-group kill and memory cap, loading a plugin from a local folder, and installing a newer registry version's files on the web (it reads them from the registry; nothing is cached offline).
- **Five new plugins (2026-12-24)**, written by hand for interview practice: `javascript` (12 lessons, 37 steps) and `typescript` (13, 35) in-app and offline on `wasm-js`, and `node` (10, 28), `react` (13, 30) and `mongodb` (10, 29) on the Node helper, each with review variants (21 in all), about 20 interview questions and a mini project; all pass `pnpm plugins:verify`. TypeScript brought **type checking in the runner**: the compiler runs natively in the worker (about 0.5 s for the first check, 15–50 ms after), its JavaScript runs in QuickJS, and checks can assert type errors as well as results (`learn.md`, "TypeScript in the runner"). A new user now has JavaScript and TypeScript installed too. Packs on Windows: Node.js under 1 KB, React 11 MB, MongoDB 35 MB. Not built: a live preview of React components in the step page (see `learn.md`), and packs for macOS and Linux (as for the other Node plugins).
- **Phase 7, built (2026-12-24)**: the phone's Learn (`apps/mobile/lib/learn/play/`): Today's Learn card (goal minutes, the streak with its free day, the routine), Continue with read-and-predict steps, review cards from the due items, explain it back by voice, Ask the tutor about a lesson, each plugin's interview questions, a compact progress page, and an offline copy of Learn's day and the installed plugins' content, with step events kept in an outbox until the connection is back. Two additive endpoints: `GET /playgrounds/today` and `GET /playgrounds/:pluginId/content` (made at build time by `phoneContent`). **Left from phase 7**: the explain-back grader itself (phase 2's endpoint; the phone is written against the contract in `learn.md`), "What does this return?" questions (they need the solution's output, so a runner at build time), typed SQL/GraphQL steps through the server sandbox (Q5), the device's own time zone (Flutter has no IANA zone name without a new package, so the phone's learning day uses the server's zone), the Today tab's old learning tile, and a real-phone check.
- Choices made while building, where this plan left them open:
  - The seed tarball is **not** kept: the SQL plugin ships `seed.sql`, and the runner builds the database once (about 15 s) and caches it in IndexedDB. The 23 MB tarball would be in git and in every build.
  - GraphQL keeps the playground's own checks as the plugin's **library** (`check: lib`), bundled with graphql-js for QuickJS, instead of rewriting 31 lessons' checks as separate `graphql-response` and script checks. Small shims stand in for graphql-yoga (status codes, masking, the plugin hooks the lessons use), `node:vm`, `node:util` and `Buffer`.
  - `StudyDay` keeps **seconds**, not minutes, so short events add up; the API reports minutes.
  - The new tables have no relation to `User` (rows are scoped by `userId`), so the schema change stays additive and separate from the old Learn's tables.
  - Until the user installs or removes a plugin, the built-ins count as installed (`installed: null`).
  - Review intervals are SM-2's (1, about 6, about 15 days) rather than a fixed 1, 3, 7, 21; three clean reviews take a step out.
  - Skills picked for the path are kept on the device (localStorage) for now; the next interview's skills come from its prep.
  - "Read in depth" and `START_LESSON` install a removed plugin when they open one of its lessons.
  - Today's old routine ("More to learn") is no longer shown on Today; the Learn card replaces it. The routine API itself stays until phase 8.
  - Phase 4: the registry is a `registry.json` file in `PLAYGROUNDS_DIR`, not a `PlaygroundPlugin` table; a plugin version is published as one JSON file of its files, not a `.tgz`; Node plugins keep each playground's own check code as a harness (as GraphQL keeps its library), instead of rewriting 95 steps' checks to the `t` API; Testing steps are `code` steps (the harness plants the mutants); a new user has SQL and GraphQL (and since the five new plugins, JavaScript and TypeScript), Node plugins are chosen; Node plugins check when you press Check, not as you type.
  - Phone code steps are passed only on the desktop. On the phone they are read and predicted; anything that shows the solution (the wrong line's fix, the gap question) is behind the same gate as the desktop's solution and is sent as SOLUTION.
  - A phone review card answered right first time is a clean PASS; a miss is a PASS with `solution: true`, so the step comes back the next day.
  - The phone's old Learn tabs (Routine, Recall, Read) stay, after the new ones, until phase 8.

Built on 2026-12-25:

- **Phase 2, done.** Offerpath AI in the lessons (`packages/ai` `learn.agent.ts`, `apps/api` `LearnAiService`, `features/learn/LessonAi.tsx`): the help ladder (plugin hints, **Explain the red check** at EXPLAIN_ERROR, a bigger hint, the approach, then the plugin's solution behind the gate), **Ask about this lesson**, **Review my code** after a pass as `{quote, problem, better}`, **Explain it back** after a lesson and on `explain` steps, and **Practise saying it** on the interview block, with voice through the existing transcription. The router moved to `modules/ai` as `UserAiRouter`; Q2 is decided as recommended (the user approved the same fallback for the assistant on 2026-12-23), with a daily limit on the OpenAI key (`learnAiDailyCap`, default 40, Settings → AI) and a CLAUDE.md line. Policy: every Learn prompt starts with `NO_CODE_SYSTEM_BLOCK`; every answer goes through the new `enforceNoCodeInProse` (inline code spans and bare statements too) on the API and again on the page; regression tests cover each path. Explain-backs are kept (`ExplainBack`); a score under 5 sends the step to review (`EXPLAIN_LOW`).
- **Phase 3 leftovers, done**: "I know this, test me"; **review variants** in the plugin format (`steps/<step>/variants/<NN-id>/`, loader, `plugins:verify`), four in SQL and two in GraphQL, used by review in turn; `ADD_TO_TODAY` for a plugin lesson (`StudyDay.picks`, shown on Today's Learn card); the e2e "fail twice → due for review tomorrow".
- **Missions as a plugin** was left open here: missions had their own engine, tests and medals (`features/mission`), and Today's card opened them by id. Done on 2026-12-28 (below).
- Choices made while building:
  - The page sends the step's own text (title, idea, task, interview line) with each AI call, instead of the server reading the catalogue, so plugins the server doesn't have (local-folder plugins, phase 4) get AI help too. It is context only, and the guard applies to every answer whatever the input.
  - Review my code is offered only after a pass in this visit (the code in the editor is the passing code); the API refuses it before the step is passed.
  - Explain it back asks the lesson's `explain` step prompt when it has one, else "Explain <lesson> to an interviewer: what it is, when you use it, and one thing to watch out for", graded against the lesson's interview lines.
  - "Fail twice" counts the starter's own red run on opening: two wrong tries of your own make three red runs, more than two, so the step goes to review.

Built on 2026-12-28:

- **Phase 3's last item, done: missions as a plugin** ([`daily-mission.md`](daily-mission.md)). `plugins/missions` (wasm-js, offline): the ten missions converted once, one lesson per mission grouped by app, one code step each with `check: tests` (the old engine's named tests, each on its own clock, now `packages/playgrounds/src/js/tests.ts`), `medals: true` and a `first-try.js`; `plugins:verify` proves every solution reaches the stretch goal, every first try gets bronze only and every starter fails. **Medals on plugin steps** are general: a `stretch` check line is a harder goal that doesn't block the pass, and a step with `medals: true` gets bronze, silver and gold by the shared rules (`loop/medals.ts`), sent with PASS and kept on `StepProgress` by the API, so desktop, web and phone count the same (the gap in `surfaces.md`). The old localStorage medals are imported once per browser, then the key is removed. **Today's mission** is picked by the API and kept on `StudyDay.mission` (`loop/daily.ts`, the old rotation), first in the desktop's and the phone's routine; the missions plugin is never a path or "next lesson" of its own. The old engine, worker, page and list are removed; `/mission/:id` redirects to the plugin step. The plugin is installed for everyone and can't be removed. Migration `20261228200000_step_medals`.
- Choices made while building:
  - Tests live in `tests.json` as a new check type rather than a plugin library: per-test time limits need the host to set a deadline per test, which a library inside QuickJS can't do.
  - A step without stretch checks would get silver on its first pass; only the missions use medals for now.
  - The idea behind a mission stays folded until silver or "Teach me the idea" (help, so no gold that run); Reset starts the clock again from the starter, but help already used in the visit still counts.
  - The gold turn ("every third day with a medal") counts the days on which bronze, silver or gold was won; imported medals have no gold day, so they count a little less.

Built on 2026-12-29 (the redesign's Learn: [`learn.md`](learn.md) "The Review queue" and "Learn tracks"):

- **One Review queue for every mistake.** `ReviewItem` holds cards from lesson steps, prep answers under 6/10, mock interview answers under 6/10, explain-it-back gaps, practice answers sent by the Interviews side (`POST /review/cards`) and the old Recall flashcards, all on the same SM-2 code; `/review` replaces the Recall page. Migration `20261229500000_review_queue`.
- **Learn tracks.** An interview's "Learn first" is a track of plugin lessons, with the prep's own lessons for topics no plugin teaches; finishing a lesson raises the interview's readiness (questions and track, half each). Every lesson shows which interview it helps.
- **Phase 8, partly done.** The old Learn's *routes and pages* are gone from the desktop and the web: `/learn-classic`, `/learn-classic/:id` and `/concept/:id` redirect to `/learn`, `/roadmap` to `/learn/path`, `/learn/progress` to `/progress` (one page with Learning and the hunt), and the Recall page is the Review queue. The Recall data was **moved, not wiped** (a change to section 7's plan: the user asked for one queue for every mistake), card by card, into `review_items`. **Left for phase 8**: deleting the old models, API modules (`/recall/*` still serves the phone's Recall tab), pages still reachable from Today and Exercises (concept links, the routine), the phone's Routine, Recall and Read tabs, and the one migration that drops the tables.
- Choices made while building:
  - The queue reuses `review_items` (a `source` column, the card's content as JSON, `@<source>` in `pluginId` for cards that aren't plugin steps) instead of a new table, so the routine, the phone and Progress keep working, and the same mistake is always one card.
  - Self-graded cards use SM-2 grades 1, 3 and 5 for Missed, Almost and Got it, and leave after four clean reviews, like plugin steps.
  - Tracks are worked out on the page from the prep, the catalogue and Learn's summary (the same `buildTrack` as `GET /playgrounds/tracks`), so a pass moves the readiness at once without a new endpoint call.
  - A whole-plugin match ("PostgreSQL") puts the plugin's three most asked-about lessons in the track, so one technology does not swamp it; Path still shows all of them.
