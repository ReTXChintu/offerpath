# Learn: playground plugins

Learn is hands-on: short lessons where you write real code and checks tell you at once whether it works. Each topic is a **plugin** you install if you want it. This page explains how the new Learn works, the plugin format, and how to add a plugin. The plan behind it, with what comes in later phases, is [`learning-playgrounds-plan.md`](learning-playgrounds-plan.md).

The old Learn's pages are gone (2026-12-29, the redesign): `/learn-classic`, `/learn-classic/:technologyId` and `/concept/:conceptId` redirect to `/learn`, `/roadmap` to `/learn/path`, `/learn/progress` to the one `/progress`. Plugin lessons and the interviews' **Learn tracks** cover what classic Learn taught; the old **Recall** flashcards were moved into the one **Review queue** (below). The old tables and API modules stay until plan phase 8 deletes them.

## What you see

| Page | Path | What it shows |
|---|---|---|
| Learn home | `/learn` | Today's minutes against the daily goal (20 by default), the streak and its free day; three cards: where to continue, the next interview's **Learn track**, and the **Review** queue (what is due, and from where); your plugins; the last explain-it-back gap |
| A plugin | `/learn/:pluginId` | Its lessons and steps, done or not, and Continue |
| A step | `/learn/:pluginId/:lessonId/:stepId` | Full width: the lesson list, the step (idea, "Say this in the interview", task, help) and the editor with live checks |
| Plugins | `/learn/plugins` | The library: install, update and remove, "Works offline" and "Desktop helper" badges, download sizes, a details panel |
| Path | `/learn/path` | One path across your plugins, built from a goal (your next interview's skills, or skills you pick), by interview (each upcoming interview's track), or plugin by plugin. The old Roadmap is merged here |
| A Learn track | `/interview/:prepId/learn` | An interview's "Learn first" as Learn lessons, with its progress and what it adds to the interview's readiness: the workspace's Learn first tab (`/learn/track/:prepId` redirects there) |
| Review | `/review` | One queue for every mistake: lesson steps, prep answers, mock interviews, explain it back, practice and the old Recall cards |
| Progress | `/progress` | One page (Learn's progress and the old Progress merged): totals, each interview's readiness, readiness by the goal's skills, weak spots, the last 5 weeks, a table per plugin, then the hunt's funnel |

`/learn/:pluginId/:lessonId` without a step opens the lesson's first step not passed yet.

### The daily loop

- **Today's Learn card** (on Today, under the mission) shows the minutes against the daily goal (change it there), the streak with its free day, and a routine that fills the goal in this order: the daily mission (today's step of the `missions` plugin, picked by the API: [`daily-mission.md`](daily-mission.md)), the step you stopped in, the reviews due today (one item, about two minutes each), lessons for the next interview, then the next lessons of your plugins. The mission, the unfinished step and due reviews are always there; the rest only while minutes are left. **On a day with a skill to learn (user decision, 2026-12-30) the session is about that skill instead**: `LearnSummary.focus` is one skill the best-match jobs ask for, the profile doesn't show and a plugin teaches. The three most wanted take turns, a day each (`loop/focus.ts`, picked by the API so every device agrees). Its next steps fill the goal after reviews and interview lessons, the card's heading says "Today's 20 minutes: AWS" and how many matches ask for it, and the mission moves to the end as an extra that isn't counted in the minutes. Below it, this week's days. (`packages/playgrounds/src/loop/routine.ts`, `features/learn/TodayLearnCard.tsx`.)
- **Spaced review.** A pass that was hard (more than two red runs reported, a hint or AI rung, or the solution) puts the step in review for tomorrow, and so does a low explain-back. Opening a due step starts it again from the starter, with a "Review" note; its pass is rescheduled with SM-2 from `packages/shared` (about 6, then 15 days), and three clean reviews take it out. A review that needs the solution starts the ladder again. When the plugin ships **review variants** for the step, a review asks the next variant in turn (the same idea on other data), then the step itself; progress stays on the step. `ReviewItem.variant` stays the seam for phase 6's AI variants. (`loop/review.ts`, `format.ts`: `reviewVariant`, `withVariant`.)
- **The path by goal** (`/learn/path`). The goal is the next interview (the soonest prep: its job's technologies and its "Learn first" topics), or skills you pick (kept on this device for now). Each skill is matched to plugin lessons: a plugin's topic ("PostgreSQL") takes all its lessons; other words ("window functions", "GraphQL fragments") take the lessons whose titles or steps name them. Matched lessons come in each plugin's order, in four stages: *Foundations* (done), *Core for this job* (started, then up to three of the most asked about), *Next up*, and *Stretch* (projects and nice-to-know). Lessons of plugins you removed show **Install**; skills no plugin covers are named. "By plugin" lists every lesson. (`loop/path.ts`.)
- **Progress** (`/progress`, under You; `/learn/progress` redirects): steps done, cards due in Review, each upcoming interview's readiness with its track, minutes this week, the streak, checks passed on the first try (no red run reported, no hint, no solution), readiness for each goal skill (the share of its steps passed), weak spots (the review list, with why and when), the last five weeks, and a table per plugin.
- **Read in depth** is now the Learn track itself: a topic a plugin teaches *is* that plugin's lesson in the track, and a topic no plugin teaches is the prep's own lesson, read in the track (with "Ask about it"). There is no classic Learn fallback any more on the desktop and the web. The API's `read-in-depth` endpoint stays for the phone.
- **The assistant** can start a lesson: `START_LESSON` ("teach me GraphQL fragments"), and `ADD_TO_TODAY` ("put window functions on today") adds a plugin lesson to today's Learn card as "You added this for today", always listed after due review; it stays for a week until its steps are done (`StudyDay.picks`). A topic no plugin lesson teaches still goes to the old routine. See `docs/assistant.md`.

### The Review queue

**One queue for every mistake** (the redesign's change 4, canvas flow "Every mistake comes back"), at `/review` (desktop: Learn → Review; web: Learn → Review). Every card is a `ReviewItem` (`packages/database`), spaced with the same SM-2 code (`packages/shared`, through `loop/review.ts` and `loop/queue.ts`), and shows where it came from and a link to retry it in its place.

| Source | Made when | The card | Retry |
|---|---|---|---|
| `plugin` | A pass that was hard (red runs, a hint or AI rung, the solution), an update, a low explain-back | The step; for a low explain-back also what was missed | Opens the step: passing it moves the card (no self-grade) |
| `prep` | A prep practice answer scored under 6/10 (`InterviewPrepService.answer` → `WeakAnswersService`) | The question, the stronger answer (or the key points), what you said, what you missed; the plugin lesson that teaches the topic, if one does | The workspace's Questions tab; a later good answer (6+) to a due card counts as reviewing it |
| `mock` | A mock interview's report: each answer scored under 6/10 (`MockInterviewService.writeReport` → `WeakAnswersService`) | The question, the stronger answer, a summary of your answer, "could be better"; the teaching lesson, if any | The mock report |
| `explain` | "Practise saying it" scored under 6/10 | The prompt, the stronger answer, your words, what to say too | The step |
| `practice` | A practice call's or practice room's answer scored under 6/10 (`WeakAnswersService`), or any client's `POST /review/cards` (below) | The question, the stronger answer, your answer, what was missed; the teaching lesson, if any | The call's or room's review |
| `recall` | The old Recall flashcards, moved once per account | The concept, one multiple-choice question copied onto the card, its explanation | – (the choice grades it) |

- **Grading.** After "Show the answer" (say it out loud or in your head first), the user picks **Missed** (tomorrow), **Almost** or **Got it**; each button says when the card comes back (`gradePreview`). SM-2 grades 1, 3 and 5; four clean reviews in a row take a card out (`GRADUATE_AFTER`). A recall card with choices grades itself (right is Got it). Space shows the answer; 1, 2 and 3 grade.
- **Order.** Due cards first, an upcoming interview's cards first among them (`card.prepId`), then by due date (`orderQueue`). The page counts due cards by source and lists what comes back later; "Remove this card" takes one out.
- **The tutor policy.** Every AI-written help text on a card (the stronger answer, the note) goes through `enforceNoCodeInProse` when the card is made, and again on the page (`prose()`), so no answer reaches the queue as code. **The question is never guarded**, whatever its source (user decision, 2026-12-29): its code is what it asks about ("What is logged?"), and it is shown as a code block. Nor are a recall card's choices and explanation, which are the concept's own stored question; the explanation shows only after a choice. Recall cards that lost their code to the guard before that date are mended from their question when the queue is read (`mendRecall`). Your own words are shown as you said them.
- **The old Recall.** The first time the queue (or the old `/recall/*`) is read, every `ReviewSchedule` row of the account becomes a `recall` card with its SM-2 state (`ReviewQueueService.moveRecall`, marked by `UserPreferences.recallMovedAt`); a frozen schedule comes back due now. Later, a concept the classic exercises schedule again is moved the same way. `/recall/due` and `/recall/answer` stay for the phone's Recall tab until phase 8, reading and grading the recall cards; Recall no longer writes the separate schedule.
- **The data** (migration `20261229500000_review_queue`): `review_items.source`, `card` (`ReviewCardContent`: title, prompt, answer, said, note, options, sourceLabel, prepId, link) and `prepId`. A plugin card has its plugin and `lessonId/stepId`; any other card has `@<source>` and its own id (`@prep` + the question, `@mock` + `interviewId:turnOrder`, `@explain` + `pluginId/lessonId/stepId`, `@recall` + the concept), so the same mistake is always one card. `GET /playgrounds/summary`'s `review` still lists plugin cards only (the routine uses it; older phone apps count it).

**Interview answers: one path.** On the API, every graded interview answer (prep questions, mock reports, practice calls, practice rooms) goes through `WeakAnswersService.send` (`modules/interview-prep`), which calls `ReviewQueueService.add` for each answer under 6 and `reviewedAgain` for the others. There is no other path, so an answer is never two cards: one card per answer, refreshed when it is graded again. Where a plugin lesson teaches the topic, the card carries it as `card.lesson` (`{pluginId, lessonId, stepId, name}`), shown as "Practise it in Learn". (The earlier route, adding the plugin lesson's step itself to Review, is gone.)

**Other clients.** A client can add a card with `POST /review/cards`:

```json
{
  "source": "practice",
  "refId": "room-1:3",
  "prompt": "How do you get each customer's latest order?",
  "answer": "Number the orders per customer, newest first, and keep number one.",
  "said": "I'd use GROUP BY on the customer.",
  "note": "Name the window function and why it can't go in WHERE.",
  "sourceLabel": "From practice · Gravity · 4/10",
  "prepId": "gravity",
  "link": { "kind": "path", "path": "/interviews/practice?prepId=gravity", "label": "Practise again" }
}
```

`source` is `practice`, `prep`, `mock` or `explain`; `refId` is your own id (the same `refId` refreshes the card instead of adding one); only `source`, `refId` and `prompt` are required. `link` is `{kind: 'step', pluginId, lessonId, stepId}`, `{kind: 'prep-question', prepId, questionId}`, `{kind: 'mock', interviewId}` or `{kind: 'path', path, label?}` (an app path). The texts are guarded on the server. Send an answer when it scored under 6/10 (`LOW_ANSWER_SCORE` from `@offerpath/playgrounds`). The API side can call `ReviewQueueService.add` (exported by `PlaygroundsModule`) directly.

### Learn tracks

**An interview's "Learn first" is a Learn track** (the redesign's change 6, canvas flow "Learn what the job asks for"), with the same progress in Learn and in the interview workspace (`loop/track.ts`, `buildTrack`):

- Each "Learn first" topic, and each of the job's technologies, that a plugin teaches becomes that plugin's lessons: a lesson-level match ("Window functions") takes up to four lessons; a whole plugin ("PostgreSQL") its three most asked-about lessons, not the project. A lesson that serves several topics is listed once.
- A topic no plugin teaches stays the prep's own AI-written lesson (`InterviewPrepLesson`), inside the track, written when opened and marked learned by hand. Technologies no plugin teaches and no prep lesson covers are named, with "Ask Offerpath to teach it".
- **Progress**: each lesson counts the same, a plugin lesson by its share of steps passed (`track.percent`); a lesson is done when every step passes (or the prep lesson is marked learned).
- **Readiness** (the % beside each interview in the side menu, and on Progress): the practice questions (answered, weighted by score: `prepReadiness`) and the track count half each; with only one of them, that one (`trackReadiness`). Passing a step updates Learn's summary, so the track and the readiness move at once.
- **Every lesson shows which interview it helps**: "Helps: Gravity interview" (gold background) on the step page's top bar and on each lesson of a plugin page (`HelpsChip`, `trackIndex`).
- Where it shows: the interview workspace's **Learn first** tab (`/interview/:id/learn`; `learnPaths.learnTrack(id)` and `/learn/track/:id` lead there), Learn home's Track card (the next interview), Path → "By interview", and Progress.

**The workspace's "Learn first" tab** (`features/interview-workspace/`) shows `LearnTrackPanel` (through `LearnFirst`, which passes the workspace's `initialOpenId` and `onPractise`):

```tsx
import { LearnTrackPanel, useLearnTrack, interviewReadiness } from '@offerpath/learn';

<LearnTrackPanel prep={prep} title="Learn first" />   // prep: PrepView from useInterviewPrep
const track = useLearnTrack(prep);                     // LearnTrack | null
const readiness = interviewReadiness(prep, track);     // 0-100 | null
```

It lists the plugin lessons (Start, Continue or Open; "Add <plugin>" when not installed), the prep's own lessons grouped by area (opened in place; "Read the lesson" from a practice section opens one through the `offerpath:open-lesson` event, as before), the readiness and "List again". **One readiness formula** everywhere: the side menu (`useInterviewReadiness()`, by prep id), the workspace header and Overview (`useReadiness(prep)`) and Today's next interview all use `interviewReadiness(prep, track)`. `LearnTrackPage` is a standalone page, kept for embedding elsewhere. For other clients (the phone): `GET /playgrounds/tracks` (every upcoming interview, soonest first) and `GET /playgrounds/tracks/:prepId` give the same `LearnTrack` from the server.

### On the phone

The phone's **Study** tab (the redesign, 2026-12-28; `apps/mobile/lib/learn/study_screen.dart`, pages in `apps/mobile/lib/learn/play/`) holds the new Learn: Review cards and Explain it back side by side (it picks an idea from the review cards, the routine, or the step before a plugin's next one: `lib/logic/study.dart`), today's mission, Keep reading, the track for the next interview, the plugins' interview questions and the plugins. It is dark by default like the desktop. The old Routine, Recall and Read tabs are gone from the phone; interview prep and practice moved to the Interviews tab. Today's **Start my day** plays Review from the same `GET /review/queue` and a short lesson from `GET /playgrounds/today`.

- **Today's Learn card**: minutes against the goal, the streak with its free day, the next interview, and the routine from `GET /playgrounds/today` (the same order as the desktop's: read and predicted here, passed on the desktop or the web app). Then Continue, the review count, the installed plugins and Progress (totals, streak, first tries, readiness for the next interview, the last five weeks, each plugin).
- **Steps**: reading steps are read and marked done (PASS); a plugin's predict steps are answered (PASS when right). Code steps are **read and predicted**, because the checks run on the desktop: "Which line is wrong?" when the starter is a full attempt one line away from the solution, and "Which line fills the gap?" (the solution with its key line blanked out, among lines from the plugin's other solutions). Both are made when the plugins are built (`packages/playgrounds/src/phone.ts`), with no runner and no AI. A code step is passed only on the desktop.
- **The tutor policy on the phone**: hints come from the API through `enforceNoCode`, and the phone strips code blocks again. The wrong line's fix and the gap question show most of the answer, so they sit behind the desktop's solution gate (a hint first, ten minutes on the step, or "Show it anyway", sent as SOLUTION), and are free once the step is passed. **Ask the tutor** opens the assistant with the page `Learn lesson` (the same as the desktop, so the API guards the reply) and the lesson's text; the phone removes code blocks from its answers once more. **Explain it back** sends `mode: explain-back` and the step's own text (`step`) with the answer, as the API's grader requires.
- **Review**: the one Review queue, every source (`GET /review/queue`; `play/review_page.dart`, rules in `lib/logic/review.dart`). The page counts due cards by source, filters by one, and lists what comes back later; the cards play one at a time with where each came from.
  - Prep, mock, practice and explain cards: "Show the answer", then **Missed**, **Almost** or **Got it** (`POST /review/cards/:id/grade`), each button saying when the card comes back. A recall card's choice grades it. The answer and the note go through the tutor policy's prose guard again (`proseOnly`). "Answer it again in the interview" answered 6/10 or more counts as the review, as on the server, so it isn't graded twice.
  - Reading and prediction steps: right first time sends a clean PASS; a miss sends PASS with `solution: true`, so it comes back the next day. A step with nothing to predict asks "I know how" or "Not yet".
  - **Code steps are never passed on the phone**: they are read and predicted, only the study time is sent, and the card stays due until the step is passed on the desktop or the web. Start my day plays the cards the phone can finish first. A step that is there for a weak explanation may never have been passed, so its fix stays shut.
  - A source this app version doesn't know shows with the server's label and is graded like the others; a card it can't read is counted in a note, never hidden.
  - Offline: the queue is kept on the phone and grades wait in their own outbox. A waiting grade is sent only while its card still has the due date it was graded at, so a lost reply or another device never makes it count twice. A server error keeps the card open to try again.
- **Explain it back**: speak (recorded, then written down by `POST /interview-preps/speech/transcribe` with the user's OpenAI key; without a key, the phone's own dictation) or type, then grade with line-by-line corrections through phase 2's explain endpoint (below).
- **Interview questions**: each plugin's `questions.md`, with model answers and "Practise with the tutor".
- **Offline**: Learn's day and every installed plugin's content are kept on the phone (`shared_preferences`), like interview preps; step events wait in an outbox (at most 500) and are sent, oldest first, on the next call.
- **Read in depth** on a prep lesson opens the plugin lesson when the API answers with one.

Learn is **dark by default** (user decision, 2026-12-24): while a Learn page is open it shows dark unless you chose Light in Settings → Appearance. The rest of the app keeps its own theme for now. The editor is CodeMirror 6 with One Dark; it highlights SQL, GraphQL, JavaScript and TypeScript, and C and C++ with a small highlighter of its own (`cParser` in `features/learn/CodeEditor.tsx`, which also indents by the open braces).

### One step

1. Read the short idea, then the task. Or press **I know this, test me**: the idea, the interview block and the help fold away, your own code is checked at once, and a pass counts the step as done (with no hint or solution it stays out of review).
2. Edit the starter. About 0.7 s after you stop typing, the checks run by themselves (Ctrl+Enter runs them now). Each check is one line: ✓ with its name, or ✗ with "expected … got …" and a friendly message.
3. Stuck? Help comes one rung at a time (design `Lesson.dc.html`):
   - **Hint** is the plugin's own hint (offline, free), then **Another hint**;
   - **Explain the red check**: Offerpath AI explains the first red check (what it expected, what your result shows, the usual kind of mistake) at the EXPLAIN_ERROR rung, with no code, and ends with one question;
   - **A bigger hint** (HINT), then **Show the approach** (SHOW_APPROACH, numbered prose steps);
   - the **solution**, behind the tutor's escalation gate: one lower rung first (a plugin hint or any AI rung), ten minutes on the step, or "Show the solution anyway". Once your checks pass it is free. The solution is always the plugin's own file, never AI.
   Every rung counts as a hint for spaced review.
4. All green: the step is saved as passed and **Next step** moves on. Then, optionally:
   - **Review my code**: Offerpath AI goes through your passing code line by line as `{quote, problem, better}`; the quote is your own code, the "better" is words, never code;
   - on a lesson's last step, **Explain it back**: one interview-style question on the lesson, spoken or typed, graded line by line (score, covered, missed, corrections, a stronger answer in prose). A score under 5 puts the step in review (`EXPLAIN_LOW`).
5. **Ask about this lesson** (under the step) is a short conversation with Offerpath AI about the idea, your code and the red checks. It teaches and says what to look at next; it never writes your answer.
6. **Practise saying it** on the "Say this in the interview" block: say the point in your own words (or type it), and it is graded the same way. `explain` steps (`prompt:` and `keyPoints:`) use the explain-back box as the step itself.

Speaking uses the existing transcription (`POST /interview-preps/speech/transcribe`, your OpenAI key; Win+H or the browser's own speech as fallbacks), through the shared Speak button.

### Offerpath AI and the tutor policy

Help follows the binding tutor policy (`packages/ai/src/agents/policy.ts`): no code below SHOW_SOLUTION, and nothing in Learn's AI is at SHOW_SOLUTION. It is enforced in four places:

1. Every Learn prompt starts with `NO_CODE_SYSTEM_BLOCK`, word for word (`packages/ai/src/agents/learn.agent.ts`: `learn-tutor`, `learn-ask`, `learn-code-review`, `learn-explain-grader`).
2. Every answer goes through `enforceNoCodeInProse` on the API: code blocks, code-like inline spans (`WHERE rn = 1`, `ORDER BY created_at DESC`, `{ id name }`, a call with arguments) and bare SQL, GraphQL or JS statement lines are removed; names stay (`ROW_NUMBER()`, `PARTITION BY`). A correction whose quote is not really the learner's code or words is dropped.
3. The page puts each AI text through the same guard again before showing it (`features/learn/LessonAi.tsx`).
4. Regression tests: `policy.test.ts` and `learn.test.ts` (each agent with a model that hands over the answer, and adversarial questions such as "just give me the code"), `learn-ai.service.spec.ts` on the API, `lesson-ai.test.tsx` on the page.

Plugin hints are rungs below the solution too, so they go through `enforceNoCode`, and a code block in a hint is replaced by a notice; a test checks every built-in hint. Ctrl+J's assistant also sees the lesson (`useAssistantScreen('Learn lesson', …)`), and on a lesson page its reply goes through the same guard.

**Where the AI runs.** Through the `UserAiRouter` (`apps/api/src/modules/ai/application/user-ai.router.ts`), as interview prep and the assistant do: Claude on your desktop first, then your own OpenAI key. On the key, Learn has a **daily limit** (`UserPreferences.learnAiDailyCap`, default 40, 0 turns it off; Settings → AI, under the key): each call on the key counts in `StudyDay.aiCalls`, and once it is reached the call is refused with "You've used today's N Learn AI calls on your OpenAI key…". Claude on the desktop is never counted. The step page says where the AI runs and, on the key, how many calls are used today.

## Where code runs

Learner code and plugin check code run on your own machine, in workers, never in the page:

| Runner | Used by | How |
|---|---|---|
| `wasm-sql` | `sql` | Real PostgreSQL (PGlite) in a worker. The plugin's `seed.sql` builds the sample database once (about 15 s), which is then cached in IndexedDB. Read-only checks run inside `BEGIN READ ONLY … ROLLBACK` on a warm database; a check that changes data gets a fresh copy, thrown away after. A check that runs past 20 s gets its worker killed (PGlite has no working `statement_timeout`) |
| `wasm-js` | `missions`, `graphql`, `javascript`, `typescript` | QuickJS (WebAssembly) in a worker, with the plugin's library or check helpers. QuickJS cuts off loops at the plugin's `timeoutMs`; the worker is killed if it does not answer a few seconds later. With `runtime.typecheck` (TypeScript) the code is type-checked and compiled first (below). `check: tests` (the missions) gives each test its own clock (below) |
| `dom` | `html`, `css`, `tailwind` | The learner's page is rendered by the app's own browser engine, in hidden sandboxed frames of the app's page, one per viewport width; the plugin's check script runs in QuickJS in the `wasm-js` worker and asks about the rendered page through host functions. A live preview sits beside the editor. See "Pages in a real browser engine" below. `tailwind` compiles the page's CSS first, in a worker of its own ("The Tailwind compiler") |
| `node` | `rest`, `testing`, `orm`, `node`, `react`, `mongodb`, `docker`, `git`, `python`, `aws`, `dotnet`, `nextjs`, `c`, `cpp`, `dart`, `microservices`, `nestjs`, `mysql`, `redis` | The desktop's Node helper (below). Desktop only: on the web these lessons are for reading, with "Open in the desktop app to run code" where the checks would be. `c` and `cpp` compile with clang from their pack and run the result as WebAssembly inside the helper ("The C and C++ runner") |

Script checks and plugin libraries run inside QuickJS (`packages/playgrounds/src/quickjs/host.ts`): the desktop's CSP forbids `eval` in the webview, and plugin code must never reach the app's session token. Host functions such as `ctx.q(sql)` are async; timers inside QuickJS are virtual.

### Pages in a real browser engine

The HTML and CSS plugins (`runtime.kind: "dom"`) are about a web page, so the page is rendered for real and the checks read what the browser made of it: flexbox, grid and media queries are judged by where the boxes are at a phone's, a tablet's and a laptop's width, never by matching text in the CSS. It works in the desktop app and in the web app, offline, with nothing to download.

**How it renders** (`packages/playgrounds/src/dom/`):

- `files.ts` (pure) builds the one document for a step: the HTML as written (the editor's `index.html`, or the step's own when the learner edits only CSS), with the step's CSS in place of its `<link rel="stylesheet" href="styles.css">`. The runner, the preview, `plugins:verify` and the tests all use it, so they render the same page.
- `reader.ts` (`PageReader`) renders that document in an `<iframe srcdoc>` per viewport size a check asks for (`{ width: 375 }`, 768, 1280 by default, 800 px tall), off screen and `visibility: hidden`, inside the app's own page. Frames are made on first use, kept for the run and removed when it ends. A new frame only gets its viewport size with the app's next layout, so the reader waits until the frame reports the width it was given and lays out before each question (a computed style in `vw` would otherwise answer for a frame without a size).

**The safety design.** Learner and plugin content must never run script in the app's page, reach the session (which is in `localStorage` of the same origin) or make a network request. Three independent locks hold that:

1. **The sandbox.** Check frames have `sandbox="allow-same-origin"` and nothing else. Without `allow-scripts` no `<script>`, event handler attribute or `javascript:` address runs, and `<meta http-equiv="refresh">` is refused; without `allow-forms`, `allow-popups` and the navigation tokens nothing is sent or opened. `allow-same-origin` is what lets the app's own code read the frame's document from outside; it gives the page nothing, since the page cannot run code.
2. **The page's own policy.** The document starts (right after its doctype, before anything of the learner's) with a Content Security Policy meta: `default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; form-action 'none'; base-uri 'none'`. So nothing loads by address: no script, style sheet, image, font, frame or object, and no form target. The reader takes the meta element out again once the document is parsed (the policy stays in force), so `head > :first-child` is the learner's own element.
3. **The app's policy.** A srcdoc frame inherits its parent's policy, so on the desktop the Tauri CSP (`script-src 'self' 'wasm-unsafe-eval'`, no inline script) applies on top. The design was validated against that exact policy string: `plugins:verify` and the tests serve their stand-in app page with the CSP read from `apps/desktop/src-tauri/tauri.conf.json`, and also without any policy (the web app's case).

The trusted reader reads the frame through DOM prototypes (`Document.prototype.querySelectorAll.call(doc, …)`), so a page's `<img name="querySelectorAll">` cannot stand in for the real thing; a page can only make its own check fail.

**How checks read the page.** Check scripts stay in QuickJS (in the `wasm-js` worker, like every script check): the worker has no DOM, so each question travels as a `{ type: 'page' }` event to the app's page, where `runners/dom.ts` asks the reader and posts the answer back (`page-reply`). A stuck worker is killed as usual and its frames are removed. Questions are async functions on `ctx`; every one takes `{ width, height }` as its last argument:

| Group | Functions |
|---|---|
| Elements | `count(sel)`, `el(sel)` / `all(sel)` (tag, id, classes, attrs, text, role, name, nameFrom, box, visible, exposed, focusable, tabbable, parent, children), `text` / `texts`, `attr` / `attrs`; `{ template: sel }` looks inside a `<template>`'s content |
| Rendering | `style(sel, prop or [props], { pseudo })` / `styles` (computed), `box` / `boxes` (the real layout box), `topAt(sel)` (what is painted on top in the element's middle: stacking contexts), `scrollTo(y)` (sticky) |
| Accessibility | `name(sel)` (the accessible name, by the accname computation of `dom-accessibility-api`), `role(sel)`, `outline()` (the headings a screen reader lists), `landmarks()`, `tabOrder()` (positive `tabindex` first, then the DOM), `contrast(sel)` (WCAG ratio of the computed colours, blended over what is behind; `aa`, `large`) |
| The document and its CSS | `doc()` (doctype, lang, title, head and body children, viewport and scroll sizes: sideways scrolling), `rules()` (every style rule from the CSSOM with its declarations, `!important`, and the `@media`, `@supports`, `@container` and `@layer` around it), `keyframes()`, `layers()` |
| Changing the page first | `setAttr(sel, name, value or null)` (a theme attribute, `open`, an inline style), `validity(sel, value)` (types a value and asks the browser's own form validation), `force(sel, state or states or null)` and `emulate({ scheme, motion, contrast, pointer })` (below) |

`ctx.html`, `ctx.css` and `ctx.files` are the editor's text. The `html` and `css` checks read what they can't produce (the system's `prefers-color-scheme` and `prefers-reduced-motion`, `:hover`, `:focus-visible`) from the CSSOM with `rules()`: the rule inside the right `@media`, not a text match. `minlength` is checked by its attribute, because browsers only apply it to what a person typed.

**Forced states and system settings** (`dom/states.ts`, added for Tailwind; any page plugin can use them). A rule in the CSSOM proves that it is there, not that it wins. `force('.btn', 'hover')` (also `active`, `focus`, `focus-visible`, `focus-within`, `user-invalid`) and `emulate({ scheme: 'dark', motion: 'reduce' })` make the browser apply it: the reader edits the frame's style sheets from outside, `:hover` becomes `:is(:hover, [data-offerpath-state~="hover"])` (the same specificity) and `(prefers-color-scheme: dark)` a condition that is always true or always false. Then the check reads the computed style, so any way of writing it passes. Ancestors of a hovered element are hovered too, and running transitions are finished before the next question. The style sheets are only touched when a check asks, or when the page's CSS was compiled: Tailwind puts `hover` and `prefers-*` queries everywhere, and its checks must not depend on how this computer is set up.

**The live preview** (`packages/learn/src/features/learn/PagePreview.tsx`). On a page step the work column gets more of the width, and the editor and the preview sit side by side when there is room for both (the preview under the editor otherwise). The preview is the same document in a frame that is really 375, 768 or 1280 px wide (Phone, Tablet, Desktop; the step's `preview.json` picks the first one), scaled down to fit, so media queries answer to the chosen width. It follows the editor 250 ms after typing and keeps its scroll position. A page that sets no colours is shown with the browser's dark defaults while Learn is dark (a `color-scheme` meta added to the preview only, with a switch beside the widths); checks always read the page with the light defaults.

The preview's sandbox is `allow-same-origin allow-forms`: with forms allowed, the browser shows its own validation messages when the learner presses a submit button, and a `<form method="dialog">` closes its dialog (a `<dialog>` opened with `commandfor` and `command="show-modal"` works without script). Nothing is ever sent: the policy's `form-action 'none'` stops every form, the preview's guard (`dom/preview.ts`, listeners the app adds from outside the frame) cancels every submit and every link except a `#place` on the same page, and the preview document also gives links and forms a new window as their default target, which the sandbox refuses to open. If the frame ever showed anything but its own page, the preview would put the page back. `dom-page.test.ts` clicks through all of this in Chromium, with and without the guard, under the desktop's policy and under none: no request is ever made.

Images by address are not loaded (the policy), so they show their alt text; lessons that need a picture use inline SVG.

**Several files in one step.** A step's code is one buffer, as everywhere. A step that edits both HTML and CSS has both in it, each after a marker line, as the Testing and Next.js plugins have theirs (`// ==== file: … ====`), written as a comment of its own language: `<!-- ==== file: index.html ==== -->` and `/* ==== file: styles.css ==== */`. The step page shows a tab per file over that one buffer (splitting and joining are lossless), and the step's own files that the learner does not edit (the `index.html` a CSS step styles) as tabs to read.

**Verification.** `pnpm plugins:verify html css tailwind` runs the same reader in a real engine: Playwright's Chromium opens a blank page that stands in for the app, served with the desktop's CSP, which loads the reader as its only script (`dist/dom-reader.global.js`, built by tsup from the same source) and then renders every solution and starter in sandboxed frames. A page that requests anything fails the plugin. Chromium must be installed (`pnpm --filter @offerpath/web exec playwright install chromium`); CI installs it before the tests. Text sizes differ between operating systems, so layout checks compare boxes with each other or with sizes the CSS sets, never with the size of a piece of text.

On the phone these steps are read and predicted like every other code step (`dist/phone/html.json`, `dist/phone/css.json`, `dist/phone/tailwind.json`).

### The Tailwind compiler

The `tailwind` plugin is a page plugin with `runtime.styles: "tailwind"`: its `styles.css` and the classes in the step's files are compiled to CSS by **Tailwind's own compiler** (the `tailwindcss` package, pinned to 4.3.5, MIT) before the page is rendered. The preview, the checks and `plugins:verify` use the same code, offline and with nothing to download. A step without a `styles.css` gets the one line of a new project, `@import "tailwindcss";`.

- **Where it runs.** `packages/playgrounds/src/runners/tailwind.worker.ts`, a worker of its own, started by the first Tailwind step and stopped with the last one that uses it. The live preview and the checks ask the same worker, and the same page is compiled once. A compile past 6 s (`@source inline` with an endless list) kills the worker, not the app, and is one red line. In Node (`plugins:verify`, the tests) the same function runs in the process.
- **What stays as it was.** The compiler is plain JavaScript without `eval`, so the desktop's CSP is unchanged, and so are the sandbox and the policy of the page frames: they get a `<style>`, as before. It imports only `tailwindcss` itself and the step's own files. `@plugin` and `@config` would run JavaScript and are refused with a message that says what to write instead. `html` and `css` don't load any of it.
- **Finding class names** (`src/tailwind/scan.ts`) is ours. Tailwind's scanner (Oxide) is native code; its WebAssembly build needs threads, so shared memory and cross-origin isolation, which neither app has. Ours reads the files as plain text with the same boundaries, and `tailwind.test.ts` compares it with the real Oxide (a dev dependency) on samples, on every file of the plugin and on Learn's own components. The compiler ignores words that are not utilities, so it only has to find the same class names, not the same words. `source(none)`, `source("…")`, `@source`, `@source not` and `@source inline` work on the step's files; a file can say where it stands in the project with a first line `// path: node_modules/@acme/ui/panel.js`.
- **What a check gets.** `ctx.css` and `ctx.files` are the editor's text, `ctx.output` is the compiled CSS, `ctx.unknown` the page's classes that have no CSS. CSS that doesn't compile is one red line, "Your CSS compiles", with the compiler's message. The plugin's checks read the rendered page and never a class name, so arbitrary values, other utilities and other variants pass when the page is right.
- **The preview** shows the last page that compiled, the compiler's message while there is a mistake, the classes without CSS (Tailwind itself is silent about them) and, folded, the CSS made from the classes. Its sun and moon button also answers `prefers-color-scheme` in the frame (`emulateScheme`), so `dark:` follows it in every engine; hover and motion there are the person's own.
- **A step in JavaScript** (`lang: javascript`, the lessons on class detection and on components) edits `component.js`. It is a source file for Tailwind and is never run in the page: the check runs it in QuickJS, puts the classes it returns on the page's elements (`setAttr`) and reads the result.

**Sizes and times** (built 2026-12-31). The compiler with its style sheets is one chunk of its own, 354 KB in the web app and 361 KB in the desktop app (about 92 KB gzipped), that only the Tailwind worker loads; the main bundle has none of it. The first compile in Node takes about 0.1 s, later ones 40 ms; a check of a step, compiled and rendered, 0.2 to 0.5 s when the computer is idle. The compiler uses `BigInt`, which the desktop's `safari13` build target refuses, so `apps/desktop/vite.config.ts` lets it through (`supported: { bigint: true }`): every WebView since Safari 14 has it.

### TypeScript in the runner

A `wasm-js` plugin with `runtime.typecheck` (the TypeScript plugin) is written in TypeScript, and its checks can assert **type errors as well as runtime results**:

- The TypeScript compiler (5.9, `strict`, target ES2022, CommonJS output) runs **natively in the runner's worker**, never in QuickJS: it only parses and checks the learner's text (`packages/playgrounds/src/ts/compiler.ts`). Its emitted JavaScript then runs in QuickJS like any wasm-js code. The compiler is its own chunk, loaded only by a TypeScript plugin (`import('typescript')` in `js.worker.ts`).
- The standard library is the plugin's `runtime.typecheck` file (`lib.d.ts`): `plugins/build.mjs` writes it from TypeScript's own ES2023 lib files (no DOM, 460 KB), and the runner adds the globals QuickJS has (`console`, timers, `queueMicrotask`, `structuredClone`, `performance`). React types are not there, so typing React props is a reading lesson.
- A script check gets `ctx.source` (the TypeScript), `ctx.code` (the emitted JavaScript), `ctx.diagnostics` (`{ line, column, code, message, category }[]`) and `await ctx.typecheck(text)` (a host function: `{ js, diagnostics }` for any text). Type tests append lines to the learner's code: a `// @ts-expect-error` line that compiles anyway is error TS2578, so "this must be refused" is checkable. Type errors also show in the output panel.
- **Measured** (laptop, TypeScript 5.9): the first check after the worker starts takes about 0.5 s (parsing the library; the worker does it while starting), later checks 15–50 ms, because the parsed and bound library is kept between runs; a TS step with a few type tests checks in 30–250 ms. The same check inside QuickJS took 1.7 s just to load the compiler, on every run (each run gets a fresh QuickJS). Size: `typescript.js` is 8.7 MB unminified (3.6 MB minified, 1 MB gzipped, as its own chunk in the web build) and is only downloaded or loaded when a TypeScript lesson runs.
- Top-level `await` doesn't compile (CommonJS output); the lessons wrap such code in an async function.

## The Node helper

Node plugins run real Node.js: Express and supertest (REST), Vitest, jsdom and React Testing Library (Testing), Prisma, Drizzle, TypeORM, Sequelize on SQLite and Mongoose on an in-memory MongoDB (ORM). That can't run in the webview, so the desktop runs it in a helper process. It has nothing to do with the job hunt: no Claude, no Chrome, no approvals, no tokens.

- **Node itself** (decision used: the plan's recommended *pinned download*, section 10 Q7). The desktop downloads Node 22.24.0 from nodejs.org the first time a Node plugin is installed, refuses it unless its sha256 matches `plugins/runtime-node.json`, and keeps only the binary in `<app data>/playgrounds/runtime/`. `OFFERPATH_PLAYGROUND_NODE` points to another Node, for development.
- **Dependency packs.** Each Node plugin has `deps/package.json` and `deps/package-lock.json`. `node scripts/playgrounds/build-packs.mjs [ids] [--install]` installs them with the pinned Node (so native modules match), runs the plugin's own build step (`deps/build-pack.mjs`: ORM generates the Prisma client, seeds the two template databases and adds the mongod binary) and writes one `.tar.gz` per plugin and OS to `.cache/playground-packs/out/`, with its sha256, download size and unpacked size in `plugins/packs.json` (committed; the library shows these sizes). On Windows today: REST 6.9 MB (22 MB on disk), Testing 33 MB (112 MB), ORM 166 MB (493 MB), Node.js under 1 KB (no dependencies; `build-packs.mjs` ships an empty `node_modules/`), React 11 MB (47 MB), MongoDB 35 MB (99 MB, mostly mongod 8.0; building it downloads MongoDB's 755 MB Windows zip once), C 63 MB (209 MB) and C++ 64 MB (218 MB): both are the pinned Zig compiler, 190 MB as one program, with headers and prebuilt libraries (below), NestJS 1.9 MB (7.8 MB: bundled, below), MySQL 33 MB (183 MB: the server without its debug files, tools and word lists, and a ready data folder; building it downloads MySQL's 281 MB Windows zip once), Redis 5.1 MB (19 MB: BullMQ, ioredis and a 5.7 MB server; "The Redis server" below). Packs are published, never committed. No `npm install` happens on the user's computer.
- **On disk** (`<app data>/playgrounds/`): `runtime/node-v22.24.0/node.exe`, `helper/` (the helper's two scripts, written from the build), and per plugin `plugins/<id>/` with `node_modules/` and `pack-data/` (the pack), `content/<version>/` (the plugin's files), `runs/` (work folders) and `installed.json`.
- **The helper** (`packages/playgrounds/node-helper/helper.mjs`, started by the Rust crate `crates/offerpath-playgrounds`). The desktop starts `node --max-old-space-size=256 helper.mjs` on the first check, with a minimal environment (only `PATH`, `SystemRoot` and the like: no `.env` values, keys or tokens) and, on Windows, inside a Job Object: each process it starts may use at most 2 GB, and closing the job kills them all, also if the app is killed. They talk in JSON lines over stdin and stdout. Each check gets its own child process (`run-child.mjs`) and work folder, with `--max-old-space-size` set to the plugin's `runtime.memoryMb`, a 30–60 s limit to load the harness, then the plugin's `runtime.timeoutMs`; past either, or over the memory cap, the child and everything it started are killed and the run is reported as stopped ("Stopped after 10 seconds…", "Your code used more than 256 MB of memory…"). The Rust side has a backstop on top: a helper that doesn't answer is killed and starts again on the next check. Services (ORM's in-memory MongoDB) start once per helper and are shared. The helper stops after 15 idle minutes, when the app quits (a clean stop: runs and services end first), or on request.
- **The webview** calls Tauri commands (`apps/desktop/src-tauri/src/playgrounds.rs`): `playground_status`, `playground_install` (files, pack, progress over a channel), `playground_remove`, `playground_run` (`{ pluginId, step, code }` → a CheckRun), `playground_helper_start` and `playground_helper_stop`. The page never names a path: the plugin's folder, harness and limits come from its installed files. Packs come only from this app's own server, Node only from nodejs.org.
- **Checks** run when you press Check (Ctrl+Enter), not as you type: a run takes one to a few seconds (Testing runs Vitest up to six times, once per mutant).
- **Missing on macOS and Linux**: the pin has their Node builds and the Rust side unpacks `.tar.gz`, but no packs are built for them yet (build-packs.mjs must run on each OS, or in CI per OS), and there is no Job Object: a killed helper can leave its children behind, and the only memory cap is V8's. A process group kill and `setrlimit` would close that.

### Node plugins

A Node plugin's manifest names its harness:

```json
"runtime": {
  "kind": "node",
  "harness": "harness/index.mjs",
  "services": "harness/services.mjs",
  "node": 22,
  "deps": "1.0.0",
  "timeoutMs": 10000,
  "memoryMb": 384
}
```

- `harness` exports `check(job)` (and optionally `prepare(job)`, run before the time limit starts). `job` has `step` (id, key, check, starter, solution, checks, extra), `code`, `root` (the folder with `node_modules/`), `content`, `workDir` and `services`. It returns `{ checks, output }` in the usual shape.
- `services` exports `start({ root, content })` and `stop()`.
- `rest`, `testing` and `orm` keep each playground's own check code as their harness, as GraphQL keeps its library: REST's `checks.js` per step (`check: script`, `{ demo, checks: [{ name, run }] }` with supertest and the playground's assert helpers); Testing's `meta.json` per step (`check: lib`: the rules as regexes, the code under test, the hidden reference and the mutants: your tests must pass on the correct code and fail on each mutant); ORM's lesson objects with their `check(ctx)` (`check: lib`). A Testing step that also edits source files has them in the same buffer, each after a line `// ==== file: src/name.ts ====`.
- `node`, `react` and `mongodb` were written for Offerpath and share one harness contract: steps are `check: script`, and the step's `checks.js` is a real ES module the harness runs in Node, with the same shape as an in-app script check: `export default async function check(ctx, t)`. `t` has `ok`, `pass`, `fail`, `info`, `equal`/`eq` (deep, `isDeepStrictEqual`, with readable expected and got) and `verdict`. `ctx` has `code`, `step`, `workDir`, `load()` (imports the learner's module fresh; a syntax or load error is one red line "Your code loads" with "(your code, line N)"), `logs()` and the plugin's own helpers. Uncaught errors and unhandled rejections become red lines, each check has a time limit with a friendly message, and absolute paths (and the Mongo URI) are hidden. Fixture files sit in the step folder and arrive as `step.extra`.
  - **Node.js** (`plugins/node/harness/index.mjs`): the learner's code is `main.mjs` (built-ins only, so its pack is empty); `ctx.node(script)` runs a script in a fresh Node process (real event-loop order, `process.exit`, signals: graceful shutdown uses `process.emit('SIGTERM')` there, so it works on Windows too) and `ctx.listen(server)` starts a server on a free port, never a fixed one.
  - **React** (`plugins/react/harness/index.mjs`): the learner's JSX (`lang: jsx`) is compiled with esbuild and imported; jsdom globals are set up in `prepare()`, and checks use React Testing Library and user-event directly (`ctx.rtl`, `ctx.user`, no Vitest). Learner code imports `countRender` from `./track.js`, so `memo`/`useCallback`/context steps are checked by counting renders (`ctx.renders()`). `useActionState` and `useOptimistic` are checked for real. There is **no live preview** of the component in the step page (decision: bundling React into the webview and a sandboxed preview frame didn't fit the step page; the checks' output shows the rendered text instead).
  - **MongoDB** (`plugins/mongodb/harness/`): `services.mjs` starts one in-memory replica set per helper (mongod 8.0, so transactions work); each run gets its own database, seeded from `harness/seed.mjs` (300 users, 120 products, 2000 orders, 600 reviews) before the time limit starts, and dropped after. `ctx` has `db`, `client` (with command monitoring, so checks count round trips), `mongoose` and `connection()`, and `explain(coll, filter, opts)`, which reads both plan formats and reports the stages, the index, keys and docs examined, and whether there is an in-memory SORT (the ESR checks).
- `dart` (2026-12-31) runs on **the learner's own Dart SDK**, the way `dotnet` uses the installed .NET SDK (`requires: ["dart-sdk-3"]`, **Dart 3.0 or newer**: records, patterns and sealed classes; verified on Dart 3.13.2, the one in Flutter 3.47). Steps are `check: lib` with a `checks.dart`.
  - **Finding Dart** (`plugins/dart/harness/sdk.mjs`): PATH first, where it is either the SDK's own `bin` or Flutter's `bin`, which holds only wrapper scripts, so the real SDK is `flutter/bin/cache/dart-sdk`; then `DART_SDK` and `FLUTTER_ROOT` when set, then the usual install folders. A missing SDK, a Flutter that has not downloaded its Dart yet ("run `flutter doctor` once") and a Dart 2 are each one red line that says what to do. `plugins:verify` skips the plugin with a note where there is no Dart.
  - **One fresh Dart VM per check run** (`harness/index.mjs`): the run's folder gets the learner's `main.dart`, the step's `checks.dart`, the plugin's own check library `lab.dart` and `run.dart`, and the VM (`dartvm`, or `dart --disable-dart-dev` on an SDK without it) runs it with `--enable-asserts`, a 256 MB heap (`--old_gen_heap_size`) and an empty package list of its own. There is **no long-running runner and no snapshot**: Dart compiles and starts a small program fast enough. **Measured** on the laptop through the helper, as the desktop runs a check: the first check after the helper starts took 0.76 s and later ones 0.6–0.9 s (Dart 3.13.2; the VM itself needs about 0.3 s for a small program; a first check after a reboot, with nothing in the file cache, was not measured). `plugins:verify dart` runs all 29 code steps, solution and starter, in about 25 s.
  - **The check library** (`harness/dart/lab.dart`, decision: a tiny assert library in the harness, not `package:test`, so nothing is downloaded at check time and the dependency pack is empty, under 1 KB): `check(label, body)`, `expect` (deep equality for lists, sets and maps, with expected and got), `ensure`, `expectThrows`, `expectThrowsAsync`, `expectType`, `printed()`, `pump()`, and virtual time: `fakeAsync((time) { … time.elapse(…) })` runs timers and microtasks on a fake clock, so "after 300 ms" and "retries at 0, 200 and 600 ms" are checked exactly and at once. `fakeAsyncSettled` then lets work that left for the real event loop finish (the done event of `Stream.periodic` with `take` does, the same limit `package:fake_async` has). Checks test behaviour, never the text of the code.
  - **Errors**: the Dart front end's compile errors (types, null safety, a switch that misses a case) are "Your code compiles" lines ending in "(your code, line N)"; when only the checks fail to compile (a missing constructor, another signature) the line is "Your code fits the checks" with the step's own sentence (`runner.json` `needs`). An exception in a check names its type and the learner's line. `dart analyze` runs beside the checks on the learner's file: its warnings (an unused variable, a `!` or `?.` that does nothing, dead code) show under the checks as notes and never fail a step; they are waited for at most 1.5 s.
  - **Limits**: each check has its own time limit (4 s; `runner.json` `checkMs`). An async check that never finishes fails alone ("Is there a Future that never completes…"); an endless loop can't be stopped from inside, so the VM is killed 1.5 s past the limit, with "Stopped after 4 seconds", the lines before it kept and the ones after marked "Not run". Over 256 MB is "Your code used more than 256 MB of memory". The helper's own limits sit above (`timeoutMs` 30 s, the Job Object). **No network**: the check runner sets `IOOverrides` and `HttpOverrides`, so `Socket.connect`, `ServerSocket.bind` and `HttpClient` throw for the code under check; `RawSocket` is not covered. Isolates work (`Isolate.run`), so the isolates step is checked for real: a timer on the main isolate must keep ticking while the count runs.
- `microservices` (2026-12-31) has the same harness contract as `node` (`plugins/microservices/harness/index.mjs`), built-ins only, so its pack is empty (under 1 KB). **It ships no broker**: Kafka needs a JVM and RabbitMQ needs Erlang, so the harness has small in-process **models** of both, a network and a database, all on one virtual clock. `ctx.world()` gives a check a fresh set; the learner's functions get their connections as arguments.
  - **The clock** (`clock.mjs`) sits behind `setTimeout`, `setInterval`, `Date`, `performance.now`, `AbortSignal.timeout` and `node:timers/promises`. `ctx.until(promise)` moves it until the promise settles (`{ value | error | stuck, elapsed }`), `ctx.run()` until nothing waits or a limit is passed (a hot loop shows as `idle: false`). No check sleeps for real.
  - **RabbitMQ** (`rabbit.mjs`, shaped like `amqplib`): direct, topic, fanout and default exchanges, competing consumers in turn, prefetch, ack/nack/reject, redelivery in the old place when a connection dies, TTLs that expire at the head of a queue, dead-lettering with `x-death`, `x-delivery-limit`, publisher confirms, `mandatory`, and a restart that keeps durable queues and persistent messages. **Simplified**: one node, no disk or replication; a delivery takes 1 ms; publishing to a missing exchange throws at once; a handler that throws counts as a crashed consumer; no headers exchange, priorities, streams, flow control or ack timeout.
  - **Kafka** (`kafka.mjs`, shaped like `kafkajs`): append-only partitions, the real key hash (murmur2, checked against known values), groups with one member per partition, a rebalance when a member joins, leaves, dies or is silent for the session timeout, committed offsets that survive restarts, auto-commit after a batch or manual commits (refused from a member that was thrown out), a failing message that holds up its partition, seek, pause, and the admin's offsets. **Simplified**: one broker, so no replicas or elections and `acks` changes nothing; a fetch takes 1 ms and returns a partition's whole backlog as one batch; every rebalance stops the whole group; no transactions, retention, compaction (a read-and-predict step) or `eachBatch`; retries of a failing message go on without the client's restart.
  - **The network** (`net.mjs`): a service can be slow, down, failing, lose its replies or get a request twice; giving up doesn't undo the work. **The database** (`db.mjs`): a primary key and all-or-nothing transactions, one at a time (so no isolation levels; the read-model lesson says what PostgreSQL needs instead). `world.process()` gives a service its own connections, and `kill()` is a crash: nothing it awaits comes back, its open transaction is rolled back, RabbitMQ requeues at once and Kafka waits for the session timeout. An `AsyncLocalStorage` context never crosses to another service or through a broker, so the correlation id step can't pass by accident.
  - The first lesson tells the learner all this, and that it is no experience of running a cluster. **Measured** on the laptop through the helper: about 0.4 s per check when nothing else ran (43 runs in 19 s, the helper’s start included), and 0.8–1.6 s in the median, 7 s at worst, while other builds kept the processor busy. `plugins:verify microservices` (solution and starter of 32 steps and 4 variants, two at a time) took 20–35 s, and 2 minutes on the busy laptop.
- `nestjs` (2026-12-31) keeps the shared contract (`check: script`, `checks.js` as `export default async function check(ctx, t)`) and runs **real NestJS 12** (Express 5, class-validator, RxJS 7, `@nestjs/config`, `@nestjs/event-emitter`, supertest; pinned by the lock file). The learner writes TypeScript with decorators.
  - **The compiler** (`plugins/nestjs/harness/compile.mjs`): TypeScript 5.9's `transpileModule`, to CommonJS. Nest injects by type, so the compiler must write decorator metadata, which esbuild doesn't. SWC does and loads faster (60 ms against 300–550 ms for the minified TypeScript), but it is a native program per OS; TypeScript is plain JavaScript, is what `nest build` uses by default, and is fast enough. TypeScript 7 has no such API in JavaScript, so the version is exact. Types are removed, not checked. Syntax errors carry the learner's own line; the few that only Node finds (`await` outside an async function) are mapped back through the source map. Output is CommonJS so that a circular import between two files gives the `undefined` dependency most Nest code bases know.
  - **The pack is bundled** (`deps/build-pack.mjs`, esbuild, at pack-build time only): every check is a fresh process, and as installed Nest is over a thousand small files. Before bundling the first check after an install took 47 s (the virus scanner reads every file) and later ones about 3 s; the pack was 11.7 MB (58 MB on disk). Bundled into a few files with shared chunks (one RxJS, one copy of each Nest class), not minified except for the compiler: 1.9 MB (7.8 MB). The licences of what went in are in `node_modules/.nestjs-lab/LICENSES.txt`. A package a new lesson wants to import must be added to `PACKAGES` there.
  - **Measured** on the laptop through the helper, with two other builds running: the first check after an install 2.6 s, later ones 1.0–2 s (V8's compiled code is kept in `runs/compile-cache` until the helper stops; the longest step, eight planted mistakes, about 4 s).
  - **`ctx`**: `load(...names)` (the learner's exports, fresh; a missing one is a red line), `app(module, { setup, override, quiet })` (a listening app on a free port of 127.0.0.1 with a supertest agent; its first eight answers show in the output panel; closed after the checks), `testing(metadata, override)` (a compiled `TestingModule`), `loadMutant({ file, find, replace }, ...names)` (a mistake planted in a given file, for the steps where the learner writes the test), `attempt`, `sleep`, `logs`. `t` also has `status(res, code, label, why)`. `checks.js` is compiled the same way, so a check can declare controllers and modules around the learner's code. A route with no answer after 2.5 s is one red line that names it.
  - **Several files in one editor**: a line `// ==== file: jobs.service.ts ====` starts a file, as in the Testing plugin; line numbers stay the buffer's.
- `mysql` (2026-12-31) runs on **a real MySQL 8.4.11** (the LTS line) from the plugin's own pack; nothing is installed on the computer. Steps are `check: script` with the contract above; the learner writes SQL (`lang: mysql`), and in two steps JavaScript with `mysql2`.
  - **The pack** (`plugins/mysql/deps/build-pack.mjs`): Oracle's own archive, pinned by version and sha256 in `harness/version.mjs` (Windows x64 and Linux x64; the pinned files' signatures were checked against MySQL's release key), cut down to `mysqld`, its five DLLs, character sets, English messages, the regular-expression data and the licence. It also carries a **ready data folder** with the accounts and the sample shop (`harness/seed.mjs`: 5,000 customers, 200 products, 30,000 orders, 60,000 order items, with no index but the primary keys), so the learner's computer never initialises a server (10–20 s).
  - **The server** (`harness/server.mjs`, `services.mjs`): one per helper. It copies the data folder to `runs/mysql-<helper's pid>-…`, picks a free port, listens on 127.0.0.1 only and gets new random passwords at every start. On Windows it starts with `--no-monitor`: without it `mysqld` is two processes, and ending the first leaves the second running. Stopping the helper ends the server and deletes the copy; when a helper was killed, the next start ends that helper's server (its process id is noted in `pack-data/server-of-<helper's pid>.pid`). `mysqld` needs Microsoft's Visual C++ runtime (`vcruntime140.dll`, `msvcp140.dll`), which nearly every Windows has; where it is missing, the check says so.
  - **A run** (`harness/index.mjs`): its own database, with copies of the tables the step names (`export const tables`), fresh statistics, and an account that can't touch the sample data or the server's settings. `ctx` has `run()` (the learner's script, statement by statement, each result in the output panel; an error is one red line with MySQL's message and the line), `explain()`, `rowsExamined()` (what the slow query log would say), `indexes()`, `columns()`, `session()`, `blocked(task)` (asks the server's own lock views, so nothing depends on timing) and `race([...])`, which runs two scripts in two sessions, one statement each in turn, so a lost update, a wait or a deadlock happens the same way every time. Checks judge results, plans and rows read, not the text of the query.
  - **Measured** on the laptop, always with other builds running beside it (it was never measured on an idle computer): at best the server was ready 1.4–1.7 s after the first check started and a warm check took 0.7–2.5 s; with the processor busy, a start took 5–13 s and a warm check 2–9 s; the slowest first check, at full load, took 47 s. Most of a warm check is copying the step's sample tables, which is why the server runs without its redo log and a step names only the tables it needs. The server uses about 230 MB of memory.
- `redis` (2026-12-31) has the same harness contract as `node` (`plugins/redis/harness/index.mjs`), with a **real server per check run** and BullMQ's own code on it. See "The Redis server" below.
- `plugins:verify` runs them in the same helper (with the pinned Node from `.cache/`, since the packs' native modules need it), with `plugins/<id>/` as the root, after `build-packs.mjs <id> --install`. For Node plugins it also checks that the solution's demo output has no errors and that every Testing step has at least two mutants, all killed by the solution.

### The C and C++ runner

The `c` and `cpp` plugins (2026-12-31) need a compiler, and the learner must not have to install one. Both use one harness (`plugins/c/harness` is the source, `plugins/cpp/harness` a copy made by `node scripts/playgrounds/c-toolchain/sync-harness.mjs`; `--check` fails when they differ) and the same compiler, each in its own pack.

**The decision, by measuring** (this laptop, Windows x64, Node 22.24; the laptop was busy with other builds, so the times are upper bounds):

| | A WebAssembly build of clang (`@yowasp/clang` 22.0.0) | A pinned native toolchain (Zig 0.17.1 as clang 22.1.8), compiling to wasm32-wasi: **chosen** |
|---|---|---|
| No install by the user | yes | yes: one program in the pack, no installer, nothing on PATH |
| C check, warm | 0.65 to 0.85 s to compile inside one long-lived process (it would have to be a helper service that keeps about 200 MB) | 0.2 to 0.7 s to compile and link, **1.2 to 1.8 s** for the whole check through the helper |
| C++ check with `<vector>`, `<string>`, `<iostream>` | **15 to 25 s** | 5 s without, **1.4 to 1.6 s** with precompiled standard headers for the whole check (2 to 3 s for the template-heavy LRU project) |
| First check after install | 4 s (loading the compiler) | C: 2.3 s. C++: 4 to 19 s once (the higher number with the laptop busy), to precompile the headers; it happens in the plugin's service, outside a run's time limit |
| C++ exceptions | its sysroot has none (`throw` does not link) | Zig's own libc++ for WASI has none either, but Zig ships the sources: the pack builds libc++, libc++abi and libunwind **with** WebAssembly exceptions |
| Size | 104 MB unpacked (not packed here) | 63 MB download, 209 MB on disk (C); 64 MB, 218 MB (C++) |
| Memory | about 200 MB resident while Learn is open | a clang process for the length of a compile |

Both run the learner's program as WebAssembly, so the sandbox is the same. The native compiler won on C++ speed, on exceptions and on memory; its cost is the larger download (still under 100 MB). wasi-sdk (the other native candidate) was not tried: its Windows download is 674 MB.

**How a check runs** (`harness/index.mjs`):

1. The learner's buffer becomes `main.c` (`main.cpp`). Lines `// ==== file: counter.h ====` split one buffer into several files (the linkage lesson), each with a `#line` directive, so every message names the **buffer's** line. The compiler itself runs on the computer, outside the sandbox, so code that would make it read other files is refused before it is compiled: an `#include` of an absolute or parent path (also written with `%:` or `??=`, or through a macro), `#embed`, and inline assembly (`.incbin`).
2. `zig clang` compiles the step's `checks.c` (which `#include`s the learner's file, so macros, `static` functions and templates can be checked) and any given `.c`/`.cpp` files to wasm32-wasi, with `-fsanitize=undefined`, `-fstack-protector-strong` and warnings on; `zig wasm-ld` links them with the check runtime and the pack's prebuilt `libc.a` (and libc++). The flags are in `harness/toolchain.mjs`. Zig's build system and cache are not used.
3. The program runs in a **worker thread** of the check's process (`harness/worker.mjs`), with a WASI of its own (`harness/wasi.mjs`): it can print, read the clock and exit, and nothing else. There is no file system, no environment, no network and no process to start, and it is never a native program. WebAssembly memory is capped at 128 MB at link time and the stack at 1 MB.
4. The program is started once to list its checks and then **once per `CHECK`**, each in a fresh instance: a crash, a leak or heap damage in one check never reaches the next. A check past its time (5 s, `lab.json` `limitMs`) ends the worker; a new one runs the remaining checks.

**What the runtime catches** (`harness/rt/lab_rt.c`, linked into every program; `lab_rt_cxx.cpp` for `new`/`delete`):

- **Leaks**, the way LeakSanitizer decides: at the end of a check, globals, the stack and reachable blocks are scanned for pointers; a block allocated in the check that nothing leads to is a leak (so is a cycle of `shared_ptr`s). C files get the line of each `malloc` and `free` through a forced include (`rt/lab_lines.h`); for C++ the message names the functions, from the WebAssembly call stack.
- **Double free, a free of a pointer that never came from malloc** (the stack, a global, the middle of a block), **`new[]` released with `delete`**.
- **Writes outside a block**: 16 guard bytes before and after each block, checked at `free` and at the end of the check; `strcpy`, `memcpy`, `strlen` and eleven more are wrapped at link time (`--wrap`) and report a NULL argument, an overflow or a read of freed memory at the call, with both sizes.
- **Use after free**: freed memory is filled with `0xDD` and never handed out again (new memory with `0xCD`), so a read gives the same obvious garbage every time, a write is noticed, and a pointer read from a freed block is named as such. `realloc` always moves the block.
- **Undefined behaviour**, with its line: signed overflow, a bad shift, division by zero, a null or misaligned pointer, an index outside a declared array, a missing return. A stack canary catches a local array that is overrun.
- **C++**: libc++ is used in its debug hardening mode with bounded iterators, so an index outside a `vector`, `front()` on an empty container, `*v.end()` and a comparator that is not a strict weak ordering stop the check with the library's own message.
- A trap (a wild pointer, deep recursion, a NULL function pointer, `abort`, a failed `assert`, an uncaught exception) is one red line in plain words, with the function it happened in.

What it does **not** catch: a read past the end of a block that stays inside the guard bytes, an overrun of a stack array that misses the canary, and data races (there are none: one thread). **Threads are not supported**: the sandbox is single-threaded WebAssembly and libc++ is built without thread support, so `<thread>` and `<mutex>` can't be included; the C++ plugin's concurrency lesson is read-and-predict.

**A step's files** (all `check: lib`): `starter.c`/`solution.c` (or `.cpp`); `checks.c`/`checks.cpp` with `CHECK("label") { EXPECT_INT(got, want); }` blocks, one result line each (`rt/lab.h` lists the macros: `EXPECT_STR`, `EXPECT_MEM`, `EXPECT_ALL_FREED`, for C++ `EXPECT_EQ`, `EXPECT_THROWS` and `COMPILES(Type, expression)`); given `.h`, `.c` and `.cpp` files; `rules.json` (regexes the code must or must not match); `lab.json` (`limitMs`, `flags`, `std`). Compiler errors in the learner's files show as "line N: error: …" with the source line; an error in the checks shows the lines that use the learner's code.

**The pack** (`scripts/playgrounds/c-toolchain/build-toolchain.mjs`, called by each plugin's `deps/build-pack.mjs`): downloads Zig 0.17.1 from ziglang.org, refuses it unless its sha256 matches `c-toolchain/zig.json` (the sums ziglang.org publishes), lets Zig build wasi-libc once and keeps `libc.a`, `libzigc.a`, `libcompiler_rt.a` and `crt1-command.o`, builds libc++ (39 files), libc++abi and libunwind with `-fwasm-exceptions`, and copies the compiler, the headers and the libraries into `pack-data/` (`zig/`, `sysroot/`, `licenses/`). The libraries are kept in `.cache/playground-packs/c-toolchain-<version>-<platform>/`, so the second pack takes seconds; the first takes about five minutes. On the learner's computer the check runtime and the precompiled headers are compiled once into `pack-data/cache/` by the plugin's service (`harness/services.mjs`).

**Not verified**: the packs were built and run on Windows x64 only. `zig.json` pins Linux and macOS downloads too and the script has no Windows-only step, but CI's Linux build of these two packs has not run yet. Installing both plugins downloads the compiler twice (the packs are per plugin); one shared compiler pack would save about 60 MB of download and 200 MB of disk, at the price of making C++ depend on C.

### The Redis server

The `redis` plugin (2026-12-31) teaches Redis and BullMQ. BullMQ is some 60 Lua scripts plus streams and blocking commands, so a model of Redis in JavaScript would not do: it needs a real server. Neither Redis nor Valkey publishes a build for Windows, and the learner must not have to install anything (no Docker, no WSL).

**The decision, by trying** (this laptop, Windows x64):

| | Who builds it | Result |
|---|---|---|
| **Valkey 8.1.13, compiled by our own pack build from the official source**: chosen | us, with MSYS2's gcc; every download pinned by sha256 | BullMQ 6.9.11 works: retries with backoff, delays, schedules, a flow, a stalled job, rate limits. 5.7 MB, up in 50 to 150 ms. BSD licence |
| Microsoft Garnet 2.2.15 (MIT, official Windows build) | Microsoft | **BullMQ doesn't work**: Garnet has no streams, so `XADD` and `XREAD` are unknown commands, also inside BullMQ's scripts, and no job is ever processed. No streams lesson either. It also needs the .NET 10 runtime on the computer |
| `redis-windows/redis-windows` (Redis 8.12 for Windows) | an unverified GitHub organisation; its builds come from GitHub Actions, its main contributor is only a nickname | not used: an unknown builder. Its recipe (MSYS2 or Cygwin) is the one we run ourselves |
| Memurai (a commercial port), and npm's `redis-memory-server`, which downloads it on Windows | a known company | not tried: proprietary, not ours to put into a pack, and the npm package can't pin a version on Windows |
| Older ports (Microsoft's 3.x, `tporadowski/redis` 5.0) | known, but no longer maintained | not tried: years without security fixes, and BullMQ recommends Redis 6.2 or newer |

Valkey is the BSD-licensed fork of Redis 7.2.4 and says `redis_version:7.2.4` to clients. Redis itself (RSAL or SSPL since 7.4, also AGPL since 8) would probably compile the same way (not tried). The lessons say that the server is Valkey, and name what is different in newer versions.

**How it is built** (`scripts/playgrounds/valkey/build-valkey.mjs`, called by `plugins/redis/deps/build-pack.mjs`; the pins are in `valkey.json` next to it):

1. The source of the release from GitHub, with the sha256 that the project publishes in `valkey-io/valkey-hashes`.
2. On Windows, MSYS2's base archive (its sha256 is published with the release) and ten packages (gcc, make, binutils and what they need) by exact version from repo.msys2.org, with the sums of MSYS2's package database. They are unpacked into `.cache/playground-packs/valkey-build/` and deleted afterwards. **Nothing is installed on the computer.** On Linux and macOS the system's `cc` and `make` are used.
3. `make valkey-server` with the C library's malloc and without TLS and systemd. The source is not patched: two compiler flags are enough (`-D_GNU_SOURCE`, `-Wno-char-subscripts`).
4. `pack-data/valkey/` gets the program, `msys-2.0.dll` on Windows (the MSYS2 runtime, unchanged, LGPL with a linking exception), `licenses/` with a notice of who built what from where, and `valkey.json`.

The result is kept in `.cache/playground-packs/valkey-<version>-<platform>/`. The first build took 5 minutes (its 118 MB of downloads were there already), a pack after that under a minute.

**How a check uses it** (`plugins/redis/harness/`):

- **One server per run** (`server.mjs`), started in `prepare()`, before the time limit, and stopped with the run. So a check can count all keys, set `maxmemory`, use `FLUSHALL` or publish without touching another run, and there is nothing to clean up. It starts so fast that a shared server would save little.
- It listens on **127.0.0.1 only**, on a free port the system picks, with a password made for the run (given through stdin, not on the command line). It writes nothing: no snapshot, no append-only file. Its working, temporary and home folders are the run's own, set explicitly: the desktop starts the helper without `TEMP`, `HOME` or `APPDATA`, and Windows then falls back to its own folder. `harness.test.mjs` always starts the helper with only the desktop's variables.
- Stopped in every case: by the run itself; with the run's process tree when the helper kills it; and when a run dies without either (out of memory), `services.mjs` finds its note in `runs/servers/` within 3 seconds and shuts it down, by its port and password, never by a process id. It does the same for leftovers when the helper starts and stops. On Windows the Job Object holds it as well.
- **The wire** (`wire.mjs`): the learner's clients and BullMQ connect through a small proxy that reads the commands. So checks judge what was really sent: how many round trips, whether `KEYS` was used. It can also break connections, refuse new ones (Redis is down), and play a process that dies right after a command arrived: `INCR` and then `EXPIRE` leaves a counter without an expiry, both in one `MULTI` doesn't. And it can let somebody else act between a command and its answer, so "compare, then delete" in two steps is caught every time, not by luck.
- `ctx` has `redis` (the learner's ioredis client), `admin` (a direct one), `client()`, `connection` (for BullMQ), `wire`, `queue(name)`, `events(name)`, `another(names)` (the learner's module a second time, with its own memory, as a second server has it), `process(script)` (a real second process, for the blocked event loop and the killed worker) and `cluster()` (a second server in cluster mode that holds all slots, so `CROSSSLOT` is the real error).
- **No long waits.** The learner's functions get the time as an argument, or the checks read the TTL; a retry's pause is read from the job, and then the job is promoted. Only the lock of a dead worker (300 to 500 ms) and a rate limit of one second are waited for.

**Measured** through the helper on the laptop when it was idle: 0.7 s for a simple check (the server's start included), 1 to 3 s for BullMQ steps with several workers, 3 s for the project step that kills two worker processes and for the cluster step (a new cluster refuses writes for 2 s). With other builds keeping the processor at 100%, the same checks took 3 to 10 s, and one took 25 s. In the desktop's own Rust helper (Job Object, a fresh install in a folder with a space, the laptop half busy) the first check took 3.8 s and later ones 3 to 7 s. `plugins:verify redis` (36 steps and 4 variants, solution and starter, two at a time) takes about a minute.

**Not verified**: the Linux build of the pack and the harness on Linux have not run yet; CI does both. macOS has no pack, as for the other plugins.

## Plugin manager

- **The registry** is `GET /api/v1/playgrounds/catalogue`: every plugin with its latest version, manifest, step outline, dependency packs (per OS: file, sha256, sizes, and whether the server has the file) and, for a version newer than this build's, a bundle. It merges the built-in catalogue with `registry.json` in `PLAYGROUNDS_DIR` (default `apps/api/playgrounds`); a published version newer than the built-in one wins. Decision used: a file in that folder instead of the plan's `PlaygroundPlugin` table: one person, a handful of plugins, and publishing stays a copy.
- **Files** are `GET /api/v1/playgrounds/files/:name` (no auth, like the app builds; plain names only): the packs, and a plugin version's files as one JSON file (`path → text`, the same map the apps bundle; decision used instead of the plan's `.tgz`, so the web can read it without an unpacker).
- **Publishing (a deploy step, not done here)**: `node scripts/playgrounds/build-packs.mjs` on each OS, then `node scripts/playgrounds/build-registry.mjs`, then copy `.cache/playground-packs/registry/` to the server's `PLAYGROUNDS_DIR` (`/data/downloads/playgrounds` in the image; see `deploy.md`). Until then the library shows the sizes from `packs.json` and says the packages aren't on the server yet.
- **Downloads survive a bad line** (`download.rs`): a dropped or silent connection is tried again with a `Range` request from the bytes already there (up to five tries in a row that bring nothing), the file route answers `206`, and what was downloaded stays for the next install. A failed install says why in the installer's own words, on the card or beside the button. Every Install and Add button in Learn uses `usePluginActions`, so none only marks a plugin as installed; its state is shared, so a long install still shows after changing pages.
- **Install** (desktop, Node plugin): Node once, the pack (downloaded beside the old one, checked by sha256 and size, unpacked, and only then swapped in), the plugin's files into `content/<version>/`, then `POST /playgrounds/installed/:id`. Built-in plugins only record the choice. A new user has SQL, GraphQL, JavaScript and TypeScript (all in-app and offline); Node plugins are chosen.
- **Required plugins**: `missions` is always installed and can't be removed (`requiredPluginIds` in `@offerpath/plugins`, `REQUIRED_PLUGIN_IDS` in `loop/daily.ts`): Today relies on it. The library shows "Part of Today" instead of Remove, the API refuses to remove it, and an account that chose its plugins before it existed gets it on its next summary.
- **Update**: the library shows "Update to x.y.z" when the registry has a newer version than the account or this computer. The same pack is not downloaded again. **Progress survives** (plan 3.7, `planUpdate` in `packages/playgrounds/src/registry.ts`): progress is keyed by `lessonId/stepId`, a renamed step takes its progress along (`formerIds`), a passed step whose content hash changed stays passed and goes to review once (`UPDATED`), and a removed step keeps its history. The server applies it when a newer version is installed, and also when a newer built-in arrives with an app update (on the next summary).
- **Remove** deletes the plugin's folder on this computer and marks it removed on the server; progress stays, so installing again brings it back.
- Loading a plugin from a local folder (plan 3.5) is not built yet.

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

A code step can ship **review variants**:

```
    steps/03-top-n-per-group/
      variants/01-top-2-by-units/
        variant.md               the variant's task (the step's own when absent)
        starter.sql
        solution.sql
        checks.js                optional; the step's when absent
        variables.json           optional extra files, over the step's
```

Variants are written by hand (the converters leave them alone); `pnpm plugins:verify` proves each one like a step. SQL ships four (inner join, left join, group by, top N per group), GraphQL two (first query, arguments), JavaScript five, TypeScript, Node.js, React and MongoDB four each, C and C++ two each, Microservices, NestJS, MySQL and Redis four each, and Tailwind CSS three.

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

- `runtime.kind`: `none`, `wasm-sql`, `wasm-js`, `dom`, `node` or `remote-emulator`.
- A `dom` plugin's step folder holds `starter.html` or `starter.css` (and the solution), `checks.js`, and as extra files the page's other half (`index.html` for a CSS step, `styles.css` for an HTML step with given styles) and an optional `preview.json` (`{ "size": "phone" | "tablet" | "desktop" }`, the width the preview opens at).
- `runtime.styles` (dom): `tailwind` when `styles.css` is compiled by Tailwind ("The Tailwind compiler").
- `runtime.lib` (wasm-js): the plugin's own library, one script QuickJS evaluates before checks. It defines `globalThis.playground = { check(step, code) }`, which returns `{ checks, output }`.
- `runtime.typecheck` (wasm-js): the declaration file with the standard library (written by `plugins/build.mjs`, not kept in the folder). When set, the learner writes TypeScript (see "TypeScript in the runner").
- `topics` match job descriptions and interview preps (the path by goal, readiness on the progress page, "Read in depth"). `notFor` lists words that make a skill someone else's although it names a topic: the CSS plugin has `tailwind` and `bootstrap`, so a prep's "Tailwind CSS" lesson stays its own.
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

- Step kinds: `read`, `predict` (choose the output; `### choices` and `answer:`), `code`, and later `files`, `test-writing`, `explain`, `project`. Testing's steps are `code` steps for now: its harness does the mutant checking.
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

  `t` has `ok`, `pass`, `fail`, `equal`, `status`, `info` and `verdict({ ok, message })`. For wasm-sql, `ctx` has `q(sql, params)`, `db.exec(sql)`, `explain(query)`, `sql`, `statements`, `results`, `rolledBack` and `before`. For wasm-js, `ctx` has `code` and `step` (plus `source`, `diagnostics` and `typecheck` for TypeScript). For dom, `ctx` also has the page functions (`count`, `el`, `style`, `box`, `name`, `outline`, `rules`…, see "Pages in a real browser engine"), `html`, `css` and `files`. Check scripts cannot `import`; shared helpers go in `runtime.checkLib`. The JavaScript and TypeScript plugins' `checks-lib.js` give `load(code, names)` / `loadOrFail(ctx, t, names)` (runs the learner's code in strict mode and returns the names it declared, with its console output), `settle()` and `advance(ms)` (virtual time: every pending timer fires at once, in order), `now()`, `eq` (deep equality with readable values), `attempt`/`attemptAsync`, `uses(code, re)` (looks at code, not comments or strings), and for TypeScript `expectNoTypeErrors`, `loadTs` and `typeTest`.
- A `predict` step's `answer:` (0-based) goes in the step's meta lines, before its first `###` section; its `### why` shows once the right choice is picked.
- `check: lib` (wasm-js): the plugin library's `playground.check(step, code)` decides.
- `check: tests` (wasm-js; the missions): the step's `tests.json` instead of `checks.js`, a list of named tests run after the learner's code, each as statements (they may `await`) with `equal(actual, expected)` at hand:

  ```json
  [
    { "name": "Finds the dinner that came twice", "code": "equal(findRepeats(...), ['e1']);" },
    { "name": "30,000 of each, in under 1.5 seconds.", "setup": "var __sms = …;", "code": "…", "limitMs": 1500, "stretch": true }
  ]
  ```

  Each test has its own clock (`limitMs`, 1 s by default; `setup` runs before the clock starts): past it the test is red ("Too slow") and the tests after it are not run. A code that doesn't load is one red line, "Your code loads". It came from the old mission engine (`packages/playgrounds/src/js/tests.ts`), which needs one QuickJS context per run with a deadline per test, so a slow answer fails the speed goal without losing the lines before it.

  A test also has `performance.now()` and `checkGrowth({ sizes: [n, m], make, run, check, atMost, grew, goal })`, and when its code returns a string, the passed line shows it. `checkGrowth` times `run` on an input of size n and one of size m (many short runs of about the same length, small and big in turns, the best of each; a miss needs eight rounds, because a busy computer runs the same work up to eight times slower for moments at a time) and fails when t(m) / t(n) is above `atMost`, so a speed goal judges how the time grows, not how fast the computer is: a wall-clock `limitMs` alone gave a slow algorithm silver on a fast CI runner. Every DSA stretch goal uses it ("Grows linearly: 4× the numbers, about 4× the time (not 16×)."), with `limitMs` only as a generous cap; when the naive version's slow part is native (`shift`, `splice`, `includes`), the sizes are 8 or 16 apart, so the gap stays wide even on a computer whose memory copies are very fast.

### Stretch checks and medals

- A check line with `stretch: true` is a **harder goal**: it doesn't block the pass (`allPassed` skips it; `stretchPassed` wants it too). `check: tests` marks a test so with `"stretch": true`; it runs only once every other test passes, shows as "Stretch goal ·" with its time, and stays neutral (○) until reached.
- A code step with `medals: true` (every mission) has **medals** (`loop/medals.ts`): bronze for a pass, silver with every stretch check green too, gold for silver again three or more learning days after the first silver, from the starter and without help. The step page is **problem first** for it: the idea and the interview line stay folded until silver or "Teach me the idea" (which counts as help), "I know this, test me" is not offered, and a gold run opens with the starter. Each better pass in a visit sends PASS with `medal: { stretch, helped, fromScratch, seconds }`; the API awards the medal by the shared rules on the learning day, keeps it on `StepProgress` (`medal`, `bronzeOn`, `silverOn`, `goldOn`, `bestSeconds`) and answers with `won` and `newBest`, which the page shows as the medal banner. So the desktop, the web app and the phone count the same medals.
- A step with `first-try.js` (every mission) is proved by `plugins:verify` to pass without the stretch goal (bronze, not silver).

## Adding or changing a plugin

1. Make the folder under `plugins/<id>/` (or convert one: `node scripts/playgrounds/convert-<id>.mjs`).
2. Add the id to `BUILT_IN` in `plugins/build.mjs`.
3. `pnpm --filter @offerpath/plugins build` loads it with the format checks and bundles it; a broken step fails the build with every problem listed.
4. `pnpm plugins:verify <id>` proves every solution passes and every starter fails, through the same engines the app runs. CI runs it for every plugin. It gives the Node helper the same minimal environment as the app (no TEMP, no home folder): a lab that needs one must make its own folder. MySQL 1.0.0 passed with a full environment and failed in the app for this.
5. After publishing (the registry on the server), `node scripts/playgrounds/live-check.mjs http://<server>:50005 <id>...` installs the lab from the live server into an empty folder with the app's own code and checks one solution and one starter. To fix a published lab, raise the `version` in its `plugin.json` and publish again: the app offers it as an update, without a new release.

The build also writes `dist/phone/<id>.json` (`phoneContent`: the lessons without solutions, the read-and-predict questions and the parsed `questions.md`), which the API serves to the phone through `loadPhoneContent` in `dist/index.cjs`. It covers every built-in plugin, the Node plugins (REST, Testing, ORM) too: their steps are read and predicted on the phone like any other code step, since nothing needs a runner.

A plugin with `lib-src/index.js` gets it bundled by esbuild into its `runtime.lib` file at build time (GraphQL does this: the playground's own engine and checks, graphql-js, and small shims for graphql-yoga, `node:vm`, `node:util` and `Buffer` in `scripts/playgrounds/graphql-shims/`).

The built-ins were converted from `interview-lab/playgrounds/` with `scripts/playgrounds/convert-sql.mjs`, `convert-graphql.mjs`, `convert-rest.mjs`, `convert-testing.mjs` and `convert-orm.mjs` (the last three copy their harness from `scripts/playgrounds/<id>-harness/`); run them again after editing a playground. Plugin content is not formatted by Prettier (`.prettierignore`), so a converter run gives the same files.

The `missions` plugin (2026-12-28) holds the ten daily missions, converted once from the old `features/mission/missions.ts` (which is gone; the plugin's files are the source now): one lesson per mission, grouped by app, one code step each with `check: tests`, `medals: true` and a `first-try.js`. See [`daily-mission.md`](daily-mission.md).

Five plugins were written by hand for Offerpath (2026-12-24), for interview practice on the MERN stack: short steps, a "Say this in the interview" block per step, hints without code, a mini project at the end, about 20 interview questions each, and the phone's read-and-predict content like the others.

| Plugin | Runner | Lessons | Steps | Covers |
|---|---|---|---|---|
| `javascript` | `wasm-js` (offline) | 12 | 37 | scope, hoisting and the TDZ; closures (counter, memoize, debounce); `this`; prototypes and classes; the event loop (predict the order, microtasks vs macrotasks); promises, `all`/`allSettled`/`race`/`any`, sequential vs parallel; arrays and immutability; destructuring and copies (`structuredClone`); coercion and errors; generators; throttle, flatten, curry, deep equal, a promise pool, retry with backoff, an event emitter; project: a search box helper |
| `typescript` | `wasm-js` + type check (offline) | 13 | 35 | basic types; interface vs type; narrowing and type guards; discriminated unions with exhaustive `never`; generics with constraints; utility types; mapped and conditional types; `unknown` vs `any`; `as const` and `satisfies`; typing async code and API responses; a tiny zod (runtime validation, inferred types); React props (reading); project: a typed event bus and API client |
| `node` | `node` (desktop) | 10 | 28 | event loop phases, `nextTick` vs promises vs `setImmediate`; `EventEmitter`; streams, `pipeline` and backpressure; `fs/promises` and atomic writes; worker threads; `http` without a framework; ESM vs CommonJS; config validation and graceful shutdown; a job queue with retries; project: a streaming CSV processor |
| `react` | `node` (desktop) | 13 | 30 | components and props; state and batching; keys (the index-as-key bug, reproduced); effects, cleanup and the stale closure; controlled and uncontrolled forms; lifting state; context; `useDebounce`, `useFetch` with abort; `memo`/`useCallback`/`useMemo` by counting renders; `useReducer`; error boundaries, Suspense and `lazy`; `useActionState` and `useOptimistic`; project: a job tracker board |
| `mongodb` | `node` (desktop) | 10 | 29 | CRUD with the driver; query operators and projection; skip vs keyset pagination; indexes and `explain('executionStats')`, ESR, TTL, covered queries; aggregation (`$match`, `$group`, `$unwind`, `$lookup`, `$facet`); embedding vs referencing; `$jsonSchema`; transactions; Mongoose, `populate` vs `$lookup`, `lean()`; project: an orders report |

Two page plugins were written for Offerpath (2026-12-30), for a full-stack developer whose HTML and CSS fundamentals have gaps. Same shape as the five above: short steps, "Say this in the interview", hints without code, a closing project and interview questions (24 and 25, several of them scenarios). Every code step is checked on the rendered page.

| Plugin | Runner | Lessons | Steps | Covers |
|---|---|---|---|---|
| `html` | `dom` (offline) | 11 | 30 | the document skeleton, landmarks and the heading outline; links and lists; alt text, `srcset`, `sizes` and lazy loading; tables with `scope` and a caption; labels, input types, `autocomplete`, fieldsets; native validation (asked of the browser itself), button types, `aria-describedby` and live regions; button vs div, when ARIA is wrong, focus order and a skip link, contrast; title, description, canonical and Open Graph; `defer` and `async` (read and predict); `details`, `dialog`, `template`; project: an accessible job application form |
| `css` | `dom` (offline) | 12 | 38 | specificity, `:where()` and `@layer`; `box-sizing` and margin collapse; `rem`, `em`, percent and `clamp()`; `display`; absolute and sticky positioning, stacking contexts (`z-index: 9999` and still behind); flexbox (a bar, `flex: 1`, wrapping, the `min-width: 0` trap); grid (tracks, `fr`, `auto-fit`, named areas); mobile first, container queries, fluid media; custom properties and a dark and a light theme; transitions, keyframes and `prefers-reduced-motion`; centring, a sticky footer, equal cards; project: a responsive dashboard shell |

Two more were written by hand (2026-12-31), for a TypeScript developer who knows no C or C++ beyond the basics, in the same shape (short steps, "Say this in the interview", hints without code, a project at the end, interview questions with scenario questions among them). Both run on the C and C++ runner above.

| Plugin | Runner | Lessons | Steps | Covers |
|---|---|---|---|---|
| `c` | `node` (desktop): clang to wasm32-wasi, a checked heap | 12 | 38 (30 code, 7 predict, 1 read); 22 questions | integer types, promotion and undefined behaviour (checked add, the binary search midpoint); pointers, array decay, out-parameters, pointer arithmetic and half-open ranges; strings, `strlen`, a bounded copy, `snprintf`; structs, padding and field order, a tagged union; `malloc` sizes, a leak, `realloc` through a temporary, freeing in the right order; callbacks with a `void *` context, a `qsort` comparator, a dispatch table; bit flags, popcount, powers of two, byte order; macro parentheses, `static inline`, `do { } while (0)`; `const`-correct signatures, a header and its source file (two files in one editor); lifetimes: returning a local, caller-provided buffers; a generic dynamic array, a linked list (reverse, free), a hash table with chaining; project: an arena allocator (bump, alignment, strings from one block) |
| `cpp` | `node` (desktop): clang to wasm32-wasi, libc++ with exceptions | 14 | 40 (28 code, 9 predict, 3 read); 23 questions | values, references and `const` (pass by reference, const member functions); RAII (a connection that closes itself, a rollback guard); the rule of three and of zero; move constructor and assignment, sink parameters; `unique_ptr`, `shared_ptr` and a cycle broken with `weak_ptr`; virtual destructors, `override`, slicing; function and class templates; containers and their costs, erase while iterating, a `push_back` that invalidates, `map` lookup without inserting; lambda captures, algorithms and comparators; `optional`, `variant`, `string_view`; the strong exception guarantee, a custom exception; operators and `<=>`; threads, mutexes and atomics (read and predict only); project: an LRU cache (list and hash map, O(1) checked by counting key comparisons, load on a miss, move-only values) |

A sixth one, `dart` (2026-12-31), is for interviews about the Dart behind a Flutter app. It needs no Flutter: every step is plain Dart.

| Plugin | Runner | Lessons | Steps | Covers |
|---|---|---|---|---|
| `dart` | `node` (desktop) + your own Dart SDK, 3.0 or newer | 14 | 36 | sound null safety (`?`, `!`, `late`, `required`, flow analysis); `final` vs `const`, `var` vs `dynamic` vs `Object?`; List, Set, Map, collection `if`/`for`, spread, immutable updates; named and optional parameters, closures; constructors (named, factory, const, initializer lists), `==` and `hashCode`; interfaces, mixins with `on`, extension methods; records, patterns, sealed classes and exhaustive switch; generics, bounded types, a `Result` type; errors vs exceptions; the event loop (microtasks vs events, predict the order), `Future.wait`, retry with backoff; streams (`async*`, single vs broadcast, a typed event bus); isolates (`Isolate.run`); the Dart behind Flutter state (`copyWith`, `ChangeNotifier` and `ValueNotifier` from scratch, why `const` constructors matter); project: a debounced search (a debouncer, a `debounce` stream operator, a search controller that drops stale answers) |

The seventh, `microservices` (2026-12-31), is the hands-on side of `system-design`: the learner writes and fixes the code that makes services reliable, against the broker models described in "Node plugins".

| Plugin | Runner | Lessons | Steps | Covers |
|---|---|---|---|---|
| `microservices` | `node` (desktop), models of RabbitMQ and Kafka | 14 | 43 (32 code, 8 predict, 1 read, 2 explain); 29 questions, 10 of them scenarios | when to split and who owns the data; timeouts, retries with jitter and a deadline, retry storms; circuit breaker, bulkhead; idempotency keys, the inbox; RabbitMQ: exchanges and bindings, confirms, ack after the work, prefetch, poison messages, a delayed retry; Kafka: keys and order, consumer groups, lag, committing the next offset, a dead-letter topic, heartbeats in long jobs, compaction; queue or log; the transactional outbox and its relay; sagas with compensations, a saga that survives a crash, orchestration vs choreography; a versioned read model, read your own writes; a gateway that can't be fooled by client headers, a shared rate limit, correlation ids with `AsyncLocalStorage`, what to alert on; old and new event versions; tests that break a dependency on purpose; project: an order flow over three services that survives duplicates, a crashed consumer and a slow bank |

A seventh one, `nestjs` (2026-12-31), is for a TypeScript and Express developer who has used NestJS little: what Nest adds on top, not REST or TypeScript again. 24 interview questions, six of them scenarios.

| Plugin | Runner | Lessons | Steps | Covers |
|---|---|---|---|---|
| `nestjs` | `node` (desktop): NestJS 12, TypeScript with decorator metadata | 15 | 39 (31 code, 8 predict) | modules, controllers, providers and how the container resolves them (metadata, tokens); custom providers and async factories; singleton, request and transient scope, what request scope costs, `AsyncLocalStorage` instead; `exports` and `imports`, `forRoot` and `forFeature`, `forwardRef`; the request lifecycle (predict the order, put code in the right piece); DTOs with `ValidationPipe` (`whitelist`, `transform`), query DTOs, a custom pipe; a bearer token guard, `@Roles` with the `Reflector`, `APP_GUARD` with `@Public`; interceptors (timing, envelope, cache, timeout) with just enough RxJS; one error shape, domain errors, which filter runs; config validation, lifecycle hooks and graceful shutdown; tests the learner writes, proved against planted mistakes; a repository behind an abstract class, transactions; the event emitter, `send` and `emit`, events or a queue; Nest or plain Express; project: a jobs tracker API (module, edges, HTTP tests) |

The eighth, `mysql`, was written by hand (2026-12-31), for a developer who uses PostgreSQL every day and has used MySQL little. It teaches what is different and leaves general SQL to the `sql` plugin.

| Plugin | Runner | Lessons | Steps | Covers |
|---|---|---|---|---|
| `mysql` | `node` (desktop): a real MySQL 8.4 from the pack | 12 | 36 (26 code, 10 predict); 22 questions | quoting, `LAST_INSERT_ID`, `ON DUPLICATE KEY UPDATE`; collations and `utf8mb4`, strict mode, `DATETIME` vs `TIMESTAMP`, `DECIMAL`, `ENUM`; the clustered primary key and random UUIDs, what a secondary index holds, MyISAM; `EXPLAIN` and `EXPLAIN ANALYZE`; composite, descending, covering, prefix and invisible indexes; implicit type conversion, functional indexes, `OR` to `UNION`, keyset pagination (a row comparison doesn't seek); REPEATABLE READ and MVCC, a lost update; an `UPDATE` without an index that locks the table, gap and next-key locks, a deadlock reproduced, prevented, read from its report and retried from Node; no `FULL JOIN`, recursive CTEs and window functions; generated columns on JSON, full-text search; `ALGORITHM` and `LOCK`, replication lag, backups and point-in-time recovery; project: a job queue with `SKIP LOCKED` and a Node worker with backoff |

The ninth, `redis` (2026-12-31), covers Redis and BullMQ on a real server ("The Redis server"). It leaves brokers, the outbox and sagas to `microservices`.

| Plugin | Runner | Lessons | Steps | Covers |
|---|---|---|---|---|
| `redis` | `node` (desktop), Valkey 8.1 and BullMQ 6 | 14 | 42 (36 code, 6 predict); 25 questions, 8 of them scenarios | one thread and what blocks it; counters, a one-time link; a session, recent items, tags, a leaderboard and due work in the right structure; `SCAN`, pipelines; `MULTI` without rollback, `WATCH`, Lua; cache-aside that survives Redis being down, invalidation, negative caching and jitter, the stampede; fixed and sliding window, token bucket; a lock that releases only itself, why it can still be lost, fencing tokens; pub/sub with a missed message, consumer groups, taking over a dead consumer's entries; eviction, persistence, failover (read and predict), hash tags on a cluster; BullMQ: queue and worker, retries and permanent errors, a charge that happens once, job ids, schedules, concurrency, limits and priorities, the blocked event loop that makes a job run twice, flows, alerts and retries for failed jobs, shutdown with a deadline; project: a cached, rate-limited report API whose worker is killed twice and still sends one mail |

The third page plugin, `tailwind` (2026-12-31), assumes the `css` lab and asks of every class "which CSS is this?". It is compiled by the real Tailwind 4 ("The Tailwind compiler").

| Plugin | Runner | Lessons | Steps | Covers |
|---|---|---|---|---|
| `tailwind` | `dom` with `styles: "tailwind"` (offline) | 14 | 35 (28 code, 7 predict), 3 review variants; 25 questions, 7 of them scenarios | utilities as CSS, Preflight and the trade-offs; the spacing scale, type and contrast; flexbox (`min-w-0`) and an `auto-fit` grid; mobile first (`sm:` is not "small screens"); hover, focus-visible, pressed and disabled, `group` and `peer`, styling from ARIA attributes; dark mode by system and by a switch; `@theme`, semantic tokens and `@theme inline`, `@utility` and `@custom-variant`; version 3 against 4: a config nobody reads, porting it, classes that changed their meaning; class detection (names built from strings, `@source`, a safelist); conflicting classes, a button with variants, why not `@apply`; `sr-only`, a skip link, reduced motion; a sticky header, a modal on a low screen, a form; Bootstrap's grid read and translated; project: a pricing page from a design spec with tokens, two themes and a yearly switch without script |

## Data and API

The server keeps what the user installed, progress per step, review items and study days; plugin files, drafts and check output stay on the device. Rows are scoped by user id (`packages/database/prisma/schema.prisma`: `UserPlugin`, `StepProgress`, `ReviewItem`, `StudyDay`, and `UserPreferences.learnGoalMinutes`).

| Method | Path (`/api/v1`) | What |
|---|---|---|
| GET | `/playgrounds/summary?tz=` | Goal, today, streak, the last 35 days, progress (with medals), installed plugins, due review, and `mission`: today's daily mission (picked and kept on `StudyDay.mission`) |
| PUT | `/playgrounds/goal` | `{ minutes }`: the daily goal |
| GET | `/playgrounds/installed` | Installed plugins; `null` until the user first installs or removes one (the built-ins count as installed) |
| GET | `/playgrounds/catalogue` | The registry: plugins, latest versions, packs and sizes |
| GET | `/playgrounds/files/:name` | A published pack or plugin bundle (no auth) |
| POST / DELETE | `/playgrounds/installed/:pluginId` | Install or update to the latest version, or remove (progress is kept either way) |
| GET | `/playgrounds/:pluginId/progress` | One plugin's step progress |
| POST | `/playgrounds/:pluginId/steps/:lessonId/:stepId/events` | `{ type: START\|CHECK\|HINT\|SOLUTION\|PASS, ms, failedChecks, contentHash, pluginVersion, tz, attempt, medal }`: updates the step, the study day, the streak, (with PASS and `attempt: { failedRuns, hints, solution }`) spaced review and (with PASS and `medal: { stretch, helped, fromScratch, seconds }`) the step's medal in one call; the reply has `won` and `newBest` for a medal step |
| POST | `/playgrounds/mission/swap` | `{ tz }` → `{ mission }`: another daily mission for today |
| POST | `/playgrounds/:pluginId/medals/import` | `{ records: [{ stepId, medal, bronzeOn, silverOn, bestSeconds }] }`: a browser's old localStorage medals, once (merged, never lowered; the step counts as passed) |
| GET | `/playgrounds/today?tz=` | For the phone, which has no catalogue: the routine (targets `{pluginId, lessonId, stepId}`), due review cards, installed plugins with counts and their next step, the next interview's readiness and the totals (`buildLearnToday`, `loop/today.ts`) |
| GET | `/playgrounds/:pluginId/content` | For the phone: the plugin's lessons and steps to read (no solutions), the read-and-predict questions and the interview questions; hints through `enforceNoCode` |
| POST | `/playgrounds/:pluginId/steps/:lessonId/:stepId/tutor` | `{ kind, step, code, failedCheck, priorHints }` → `{ message, question, redacted, source }`: a rung below the solution (CONCEPT_REMINDER … SHOW_APPROACH; SHOW_SOLUTION is refused). EXPLAIN_ERROR needs a red check |
| POST | `/playgrounds/:pluginId/steps/:lessonId/:stepId/ask` | `{ step, question, code, failedChecks, history }` → `{ answer, redacted, source }` |
| POST | `/playgrounds/:pluginId/steps/:lessonId/:stepId/review-code` | `{ step, code, solution }` → `{ summary, lines: {quote, problem, better}[] }`; only once the step is passed (409 before) |
| POST | `/playgrounds/:pluginId/steps/:lessonId/:stepId/explain` | `{ step, mode: explain-back\|say-it, question, keyPoints, answer, spoken }` → the grade; kept in `ExplainBack`; a low explain-back adds a review item |
| GET / PUT | `/playgrounds/ai` | `{ cap, usedToday, source }`; PUT `{ cap }` sets the daily limit on the OpenAI key |
| GET | `/review/queue` | Every review card (`ReviewQueueView`: cards due first, an upcoming interview's first; `due`; `bySource`); moves the old Recall schedules in first |
| POST | `/review/cards` | `{ source, refId, prompt, title?, answer?, said?, note?, sourceLabel?, prepId?, link? }` → `{ card, added }`: a card from the Interviews side (or any source but plugin steps) |
| POST | `/review/cards/:id/grade` | `{ grade: missed\|almost\|got-it }` or `{ choice }` (recall cards) → `{ card, graduated, nextDueAt, correct?, correctIndex? }`; 409 for a plugin step (pass it instead) |
| DELETE | `/review/cards/:id` | Takes a card out of the queue |
| GET | `/playgrounds/tracks` | The upcoming interviews' Learn tracks, soonest first |
| GET | `/playgrounds/tracks/:prepId` | One interview's Learn track |
| POST | `/interview-preps/:id/lessons/:lessonId/read-in-depth` | `{ pluginId? }` → `{ pluginId, lessonId, name }` when a plugin teaches it, else the old `{ technologyId, name }` |

- The learning day has the same 06:00 boundary as the daily plan, in the device's zone (`tz`) or the server's.
- Time counts only while the page is visible and you typed, clicked or scrolled in the last two minutes; one event adds at most five minutes.
- The streak counts days the goal was met. One missed day a week (Monday to Sunday) is free and does not break it; today only counts once its goal is met. (`packages/playgrounds/src/loop/streak.ts`)

## Tests

- `packages/playgrounds` `missions.test.ts`: the missions plugin (ten code steps with medals; a first try gets bronze, the solution silver, through the wasm-js engine), `check: tests` (a typo, an endless loop stopped and the rest skipped, logs and expected/got, the stretch goal waiting for the rest, no way out of the sandbox, a missing tests.json refused, `performance.now()` and a returned line, `checkGrowth` passing linear work and failing quadratic work, with the same verdicts on a clock three times as fast or as slow), the medal rules (gold only days later, without help, from the starter; merging), the daily pick (kept all day, swaps through all, a gold run every third medal day) and the mission first in the phone's routine.
- `packages/playgrounds`: the format and loader, compare messages, the QuickJS host (async host calls, virtual timers, a stopped loop, a promise that never resolves), both engines (PGlite for real), the worker runner (a killed worker, newest run wins), the streak; `typescript.test.ts`: the compiler (type errors with their line, emitted JavaScript, strict mode and the playground globals, an unused `@ts-expect-error`, syntax errors, later checks fast) and the engine with TypeScript (types and runtime results from one script, a loop in compiled code stopped, a runner without a compiler).
- `apps/api`: `playgrounds.service.spec.ts` (events, time cap, goal and streak, the 06:00 boundary, install and remove; medals with the pass and gold days later; the old medals imported and never lowered; today's mission kept all day and swapped; the missions plugin can't be removed and comes back for older accounts).
- The Review queue: `packages/playgrounds` `queue-track.test.ts` (SM-2 on Missed, Almost and Got it, the buttons' days, a recall card's choice, interview cards first, counts by source); `apps/api` `review-queue.service.spec.ts` (a card from a low prep answer, a good retry reviewing it, mock report cards, a weak "Practise saying it", a practice card guarded against code, grading and graduating, a plugin card refused, the Recall move kept to its schedule and done once, remove); `packages/learn` `review.test.tsx` (every source in one queue, the answer behind "Show the answer" and guarded again, the grade sent, a plugin card opening its step, a recall card grading itself, the filter).
- Learn tracks: `queue-track.test.ts` (Learn first as plugin lessons and the prep's own, readiness going up when a lesson passes, which interview a lesson helps) and `packages/learn` `track.test.tsx` (the track page, passing a lesson raising the readiness, "Helps:" on a plugin's lessons, Learn home's track card, Path by interview, the one Progress page); `interview-prep.test.tsx` (Learn first as the track).
- Redirects: `apps/desktop` and `apps/web` `App.test.tsx` (classic Learn, Roadmap and the old Progress addresses).
- `packages/learn` `features/mission/mission.test.tsx`: the mission card (today's mission from the summary, the medal shelf, swap, a gold run), a mission step (problem first, each better pass sent with how it went, the banner from the API's medal, the idea counted as help), the old localStorage medals imported once, and the old URL redirect.
- `packages/learn`: the step page (live checks, the gated solution, hints without code, the saved pass), home and plugin pages, and the tutor-policy check over every built-in hint; `lesson-ai.test.tsx` (Explain the red check, the bigger hint and the gate, the daily limit, Ask about this lesson, I know this, Review my code, Practise saying it, an explain step, a review with a variant), all with AI answers that try to hand over code.
- `packages/ai`: `policy.test.ts` (the prose guard) and `learn.test.ts` (every Learn agent under a model that hands over the answer and adversarial questions).
- `packages/playgrounds` `phone.test.ts`: the read-and-predict questions (wrong line only from a one-line difference, the gap's distractors from the same language, no randomness, no solution sent), `questions.md`, and `buildLearnToday`.
- `apps/api`: `learn-ai.service.spec.ts` (desktop first, the OpenAI key, the daily limit, also when the desktop drops mid-call, review only after a pass, explain-back to review) and the assistant's ADD_TO_TODAY for a lesson and its guarded reply on a lesson page.
- `apps/api`: `today` (the routine, the next interview's readiness) and `content` (hints under the tutor policy, no solutions).
- `apps/mobile`: `test/services/learn_api_test.dart` (offline copies, the event outbox, explain-back and transcription bodies), `test/logic/review_test.dart`, `test/services/review_api_test.dart`, `test/learn/review_page_test.dart` and `test/review_count_test.dart` (the Review queue: every source, grading, offline, errors, one count everywhere) and `test/learn/play_pages_test.dart` (the Today card, read and predict with the gate, explain it back by voice, the tutor without code, Read in depth, progress).
- `apps/web/e2e`: Playwright (`pnpm --filter @offerpath/web e2e`): open a GraphQL lesson, type the solution, every check green, the pass saved; the same for SQL on PGlite; a TypeScript step type-checked in the worker (the compiler's errors first, then all green); and fail twice, then pass: the try is reported with three red runs and the step is a weak spot due tomorrow.
- `pnpm plugins:verify`: every built-in plugin and every review variant, in CI (the Node plugins after building their packs on the runner; `html`, `css` and `tailwind` in Playwright's Chromium under the desktop's CSP).
- The page runner: `packages/playgrounds` `dom-files.test.ts` (file markers split and joined losslessly, the document with the policy first and the CSS in place of its link, a style that cannot close its own element, colour parsing, blending and WCAG contrast) and `dom-page.test.ts`, in a real Chromium (CI installs it before the tests; skipped only on a developer's computer without it): a hostile page runs no script, reads no session and requests nothing, under the desktop's policy and without one, also after the policy's element is removed; frames are gone after a run; DOM clobbering; layout by viewport width (flex, `auto-fit`); viewport units on a new frame's first question; the document, stacking and sticky; accessible names and where they come from, landmarks, the heading outline, the tab order, contrast; rules with their `@media`, `@layer`, `@container` and nesting; a theme attribute, the browser's own form validation, a `<template>`'s content; a dom plugin end to end through QuickJS; and the preview's frame clicked through with and without its guard. `runners.test.ts`: the dom runner answering a worker's page questions, and a stuck worker.
- `packages/learn` `page-preview.test.tsx`: the sandboxed preview with the policy first in its document, the width switch and the step's `preview.json`, the page's colour scheme, a tab to read for the HTML a CSS step styles, the preview following the editor, two files over one buffer.
- The Tailwind compiler: `packages/playgrounds` `tailwind.test.ts` (our class scanner against Tailwind's own on samples, the plugin's files and real components; names built from pieces never found; `source(none)`, `@source` and paths; the theme, utilities and variants of a `styles.css`; mistakes in the compiler's words; JavaScript plugins and config files refused; media queries and selectors rewritten for forced states), `tailwind-page.test.ts` in a real Chromium under the desktop's policy (layout by width, forced hover, focus and pressed with transitions finished, `prefers-*` answered by the check and never by the computer, contrast of `oklch` colours, a step end to end and a CSS mistake as one red line) and `runners.test.ts` (one worker for the preview and the checks, one compile per page, an endless compile killed). `packages/learn` `page-preview.test.tsx`: the compiled CSS in the preview, a class without CSS named, the last good page kept during a mistake.
- `apps/web/e2e/learn-pages.spec.ts`: an HTML step, a CSS step and a Tailwind step in the built web app: the preview, the solution typed, every check green, the pass saved, the preview's page really one column at 375 px and five at 1280 px, and no request leaving the page.
- The Node helper: `packages/playgrounds/src/__tests__/node-helper.test.ts` (a run, the clean environment, a run past its time limit, the memory cap, a harness that does not load, shared services, files outside the root, a stop with a run in flight) and `crates/offerpath-playgrounds/tests/` (Rust: start, a run, the time limit, a helper that doesn't answer killed by the backstop, the V8 cap, the Job Object's native memory cap, a clean stop; install, a damaged pack refused with the old one kept, update, the same pack not downloaded again, remove, paths outside the plugin refused).
- The C and C++ runner: `plugins/c/deps/harness.test.mjs` (`node --test`, through the real helper and pack: the buffer split into files with the buffer's line numbers, clang's and the linker's messages, includes that reach outside the step refused; a pass, expected and got, a compile error at the learner's line, a missing function, warnings; a leak with its line, memory a global still points to, a double free, a free of a stack pointer, an overflow at the copy and at the free, a write after free; undefined behaviour with its line; an endless loop stopped with the checks after it still run; a crash in one check; printed output; the sandbox (no files, no environment); the 128 MB cap; several files in one buffer; rules) and `plugins/cpp/deps/harness.test.mjs` (the harness copy matches the C plugin's; `EXPECT_EQ` on strings and vectors; exceptions caught, thrown by the library and escaping; libc++ stopping a bad index, `*end()` and a bad comparator; `new[]` with `delete`, a leaked `new`, a `shared_ptr` cycle; freed memory read as 0xDD; a compile error at the learner's line; `COMPILES`).
- `packages/learn` `code-editor.test.ts`: the C and C++ highlighter (a preprocessor line and its header name, types, keywords, calls, comments across lines, indentation by open braces).
- The Dart harness: `plugins/dart/deps/harness.test.mjs` (`node --test`, in CI after Flutter is set up): finding Dart (its own SDK on PATH, the one inside Flutter, none, a Flutter with no Dart yet, Dart 2 refused and a Dart 3 later on PATH preferred, a missing SDK as one red check), the front end's and the analyzer's messages read, and real runs through the Node helper (a right answer with virtual time, async and no network; expected and got; compile errors at the learner's lines; code that no longer fits the checks; an endless loop stopped with the earlier lines kept, then working again; a Future that never completes; the memory cap; the analyzer's notes; `fakeAsyncSettled`). Skipped without a Dart SDK, like `plugins:verify`.
- The broker models: `plugins/microservices/deps/harness.test.mjs` (`node --test`, in CI): the clock (order, stuck promises, `AbortSignal.timeout`, `node:timers/promises`, the `AsyncLocalStorage` context of a timer); the database (unique ids, rollback, one transaction at a time, a process that dies inside one); the network (error statuses, a caller that gives up, a lost reply, a duplicate, no context leaking to the other side); RabbitMQ (topic patterns, routing, prefetch, redelivery, `noAck`, `x-death`, the delivery limit, TTLs and delayed retry, a double ack, confirms, a restart); Kafka (the key hash, order per key, one member per partition, a crash in a batch and the session timeout, committed offsets over a restart, seek, a message that blocks its partition, a silent member and `heartbeat()`, a refused commit, lag); and the harness through the real helper (an hour of virtual time, syntax errors, a missing export, a stuck promise, a background rejection).
- The NestJS harness: `plugins/nestjs/deps/harness.test.mjs` (`node --test`, through the real helper and pack, in CI): the buffer split into files with its line numbers; injection by type and the answer shown; a provider Nest can't resolve; syntax errors on the learner's line, also one only Node finds; a run-time error's line in the right file; a missing export; a route that never answers; a crash after the answer; `process.exit` refused; an endless loop; a planted mistake, and a given file that was changed.
- The MySQL server and harness: `plugins/mysql/deps/harness.test.mjs` (`node --test`, in CI, through the real helper and pack; skipped without the pack): scripts split like the mysql client does; a run's own copy of the tables, plans, rows examined; an SQL error at the learner's line; rows compared by names, count, order and values; two sessions with a deadlock and a waiting statement; no database or session left for the next run; the learner's account refused outside its own database; an endless statement stopped; **the facts the predict steps teach, asked of the server itself**; only 127.0.0.1, a free port, no empty or built-in password; no server left after a stop, nor after a killed helper's next start.
- The Redis plugin: `plugins/redis/deps/harness.test.mjs` (`node --test`, in CI, with the real server and through the real helper): the pack's version and licences; a server in a folder with a space, reachable only on 127.0.0.1 and only with its password, nothing written, gone after `stop()`, and swept when its run is gone but not before; commands read from any cut of the bytes, round trips counted, the crash between two commands, broken connections; runs side by side with a server each; the usual mistakes as one red line; no password, port or folder in the output; an endless loop and a memory hog stopped with their servers; BullMQ's retries, delay, schedule, flow and a killed process's job; `CROSSSLOT` in cluster mode; the helper stopped in the middle of a run.
- The registry: `registry.test.ts` (versions, `planUpdate`, the node runner) and `playgrounds.service.spec.ts` (defaults, an update keeping progress).
- `packages/learn`: the library with Node plugins (badges, sizes, install on the desktop with the pack) and a Node step on the web.
