# Surfaces: which feature works where

A list of every Offerpath feature and where it works today: the **desktop app** (Tauri, Windows), the **web app** (browser, `http://<server-ip>:50004`) and the **phone app** (Flutter, Android). Each row also says what the feature needs and what we recommend for the redesign.

Checked against the code on branch `profile-sync-same` (v0.10.25 plus phases 2, 3 and 7 of the Learn plan), 2026-12-24: the routers and navs (`apps/desktop/src/router.tsx`, `apps/desktop/src/shell/nav.ts`, `apps/web/src/router.tsx`, `apps/web/src/shell/nav.ts`), the phone's tabs (`apps/mobile/lib/screens/shell_screen.dart`, `screens/home_screen.dart`, `learn/study_screen.dart`, `learn/interviews_screen.dart`, `screens/inbox_screen.dart`, `screens/more_screen.dart`; phone columns updated for the redesign on 2026-12-28), the desktop's Tauri commands (`apps/desktop/src-tauri/src/commands.rs`, `practice_call.rs`), the requests the web and phone may send to the desktop (`crates/offerpath-core/src/remote/dispatch.rs`, `apps/web/src/hunt-client.ts`) and the API modules (`apps/api/src/modules/`).

## How to read the tables

| Mark | Meaning |
|---|---|
| ✅ | Works on this surface |
| 👀 | View only (it shows the data, it can't change it) |
| 🎛 | Remote control: this surface asks the desktop, which does the work. Needs the desktop online |
| ⏳ | Coming: built on a branch that isn't merged yet |
| ❌ | Not available |
| 🔒 | Needs HTTPS. The web app runs on plain `http://`, and browsers give the microphone and camera only to HTTPS pages. Works once the planned HTTPS domain is set up (`docs/deploy.md`, `docs/practice-room.md`) |

"Needs" is the reason a feature lives where it does:

- **Claude CLI**: the user's own `claude` on the desktop. Learning AI also runs there, as jobs the API sends over the hub. Interview prep, the assistant and Learn's lesson help fall back to the user's **OpenAI key** when the desktop is offline (`UserAiRouter`).
- **Chrome**: the user's own Chrome with their job-site and Gmail sign-ins.
- **System audio**: hearing another app's sound (WASAPI loopback, Windows).
- **Mic / camera**: the browser's microphone or camera. In a browser this needs a secure context (HTTPS). The desktop webview is allowed on the app's own pages.
- **Node helper**: the Node process the desktop starts for Node plugins (branch `worktree-agent-ab7c4054b2564d73a`).
- **OpenAI key**: the user's own key, saved in Settings → AI. Never a server-wide key.
- **Local files**: files on the user's computer (resumes, project folders, logs).

---

## Today

| Feature | Desktop | Web | Phone | Needs | Recommended change |
|---|---|---|---|---|---|
| Today page (daily plan: learning, hunt to-dos, interviews coming up) | ✅ | ✅ | ✅ (Today: the 10-minute plan, next interview, streak, applied today, the agent line) | Account | Keep on all three as the home screen. Done on desktop and web (2026-12-29): the heading says the day's fact ("Interview today at 16:00"). |
| **Employers waiting for you**: every question, test, interview without a time and offer from the application emails, with its deadline, until marked Done (a newer email brings it back) | ✅ | ✅ | ✅ (first on Today; long-past ones only on the computer) | Account (`GET /today/employers`) | New 2026-12-30. Reminders each morning, and in the evening for what is due that night or the next day. |
| **Start my day**: one plan of about 35 minutes (needs you, review, the next interview's weak answers, Learn), played like a list you can pause | ✅ | ✅ | ✅ (a 10-minute plan built on the phone by `buildDayPlan`; can switch to `GET /today/plan`) | Account | Done on desktop and web (2026-12-29). The place in the plan is kept per day on the account, so it continues on any device. Approvals are only linked, never approved from the plan. |
| Morning notification ("Your day is ready", one tap opens Start my day; never starts by itself) | ✅ (system notification, time on Today) | ❌ (no notifications on the web) | ✅ (local, once a day 07:00–11:00, on/off in Settings; opens the plan, never plays it) | Desktop running / FCM | Done on the desktop (2026-12-29). |
| Agent panel on Today (state, start / stop the hunt) | ✅ | 👀 (a Hunt card: how many need you, the review queue; start / stop on the review queue) | 🎛 (one line on Today; More → Run on your desktop has the panel with Stop) | Desktop agent | Show the same small agent card on web Today too, as a remote control. |
| Today's Learn card (minutes, streak, routine; the day's skill from the best-match jobs) | ✅ | ✅ | ✅ | Account | Keep. The day's skill is new 2026-12-30. |
| Daily mission (one 10–15 minute problem) | ✅ | ✅ | 👀 (in the routine, read and predicted) | Runs in the page (QuickJS); medals and today's pick on the account | Done (2026-12-28): a step of the `missions` plugin; medals sync to the account (`docs/daily-mission.md`). |
| Coming up (interviews and preps in the next three days, reminders) | ✅ | ✅ | 👀 (next interview on Today and Interviews; More → Calendar) | Account | Add today's own events and reminders to the phone's Today. Done on the phone (redesign, 2026-12-28). Calendar in More. |
| Desktop online / offline status | ✅ (top bar pill) | ✅ (strip under the menu on every page) | ✅ (banner) | Hub | Keep. |
| AI work waiting for the desktop (a prep to write, a mock interview's feedback), with Cancel | – (runs at once) | ✅ ("N tasks waiting" in the strip; a panel on Today) | ❌ | API (`GET /desktop/waiting`) | Done on the web (2026-12-29). Approvals and other hunt requests still fail at once while the desktop is offline: queueing them is a separate change. |

## Job hunt

| Feature | Desktop | Web | Phone | Needs | Recommended change |
|---|---|---|---|---|---|
| Start / stop a job hunt, find jobs only, prepare applications only | ✅ | 🎛 | 🎛 | Claude CLI, Chrome | Keep the remote control. |
| Company careers / Telegram / sources in a hunt | ✅ | 🎛 (start only) | 🎛 (start only) | Claude CLI, Chrome | Keep. |
| Jobs list and filters | ✅ | 👀 | ❌ (removed: job lists left the phone) | Synced data | Keep. Keep. Phone: removed in the redesign (change 7). Keep on desktop and web. |
| Job detail: match analysis, skills | ✅ | 👀 | 👀 (only on an approval card and its Details) | Synced data | Keep. Keep. Phone: the approval card shows the match; the job list is gone. |
| Reject a job, generate a resume for it | ✅ | 🎛 | ❌ (the jobs list left the phone) | Claude CLI | Keep. |
| Save a job, analyse again, delete a job | ✅ | ❌ (buttons show but fail) | ❌ | Desktop store | On the web the buttons are shown and then refused with "That can only be done in the desktop app". Hide them on the web, or add them to the desktop requests. Done (2026-12-29): hidden on the web (`HuntClient.can`). On the web the buttons are shown and then refused with "That can only be done in the desktop app". Hide them on the web, or add them to the desktop requests. |
| Apply from a link / "A job I found" | ✅ | 🎛 | 🎛 (More → Run on your desktop) | Claude CLI, Chrome | Keep. |
| Queue (what the agent runs next, remove, clear) | ✅ (Agent page) | ❌ | 🎛 (More → Queue) | Desktop agent | The web client already allows `list_queue`, `remove_queued_task` and `clear_queue`; add a small queue panel on web "Needs you". |
| **Review queue** (Hunt → Review queue, `/review-queue`; change 2): one card shows everything that will be sent (why it matches, the CV and cover letter, every form answer, an email application's exact email); A approve, E edit, R reject, strictly one at a time, a few seconds to undo | ✅ | 🎛 (same queue as a remote control; editing the CV and cover letter, the receipt's screenshot and auto-apply rules show `SurfaceNotice`) | 🎛 (Inbox) | Rust core gating | Built (`ReviewQueuePage` in `@offerpath/hunt`). It replaces Applications + Answers + Job detail for approving; Applications and Jobs stay lists to browse. It approves only through `approve_application` (with `applyNow`), rejects through `reject_application`: no new path approves anything (test `review-queue.test.tsx`). |
| Approvals: approve or reject an application | ✅ | 🎛 | 🎛 (Inbox, one at a time: Next after each decision) | Rust core gating | Keep. The gating stays in the Rust core; web and phone only send the request. Keep. The gating stays in the Rust core; web and phone only send the request. Keep. Phone: approvals moved to the Inbox, one card at a time. The gating stays in the Rust core; web and phone only send the request. |
| Answer an application's questions | ✅ | 🎛 | 🎛 (in place in the Inbox) | Rust core gating | In the review queue: a new form question is asked once on the card and saved to the answers (`answer_application_questions`, `saveForReuse`), reused next time. Keep. |
| Receipt of a sent application: when, the on-screen evidence, a screenshot of that page, what was sent | ✅ | 👀 (screenshot stays on the desktop: `SurfaceNotice`) | ❌ | Claude in Chrome's screenshot, desktop files (`receipts/<id>.png`) | Built: the apply run's last Claude in Chrome screenshot is saved only for a submission with evidence (`evidenceScreenshot`); shown in the queue's Done today and on the application page. |
| Auto-apply (approves matches ≥ score itself, daily cap) | ✅ | ❌ | ❌ | Desktop settings only (CLAUDE.md) | Must stay desktop-only. Web and phone may show the "auto-approved (match N ≥ T)" label, never the switch. Must stay desktop-only. The desktop reports its rules read-only in `get_agent_status` (`autoApply`); there is still no settings request. Must stay desktop-only. Web and phone may show the "auto-approved (match N ≥ T)" label, never the switch. |
| Apply runs in Chrome (stops on unknown questions, assessments, accounts, payment) | ✅ | 🎛 (Apply now) | 🎛 (Apply now) | Claude CLI, Chrome | Keep. |
| Email applications: review and edit the email, then "Approve & Send" | ✅ | 🎛 (in the review queue: the exact email from `get_application`, edited with E) | 🎛 (approve as prepared, no edit) | Gmail in Chrome | Fix the web: its client doesn't fill the email draft, so the button stays disabled. Then allow editing on the phone too. Email applications are never auto-approved. |
| Mark a manual step done, set an application's status | ✅ | 🎛 | 🎛 | Desktop store | Keep. |
| Application notes | ✅ | ❌ (not shown) | ❌ | Desktop store | No web page offers it; `HuntClient.can` says no if one does. |
| Resumes and cover letters: view | ✅ | 👀 | 👀 | Synced data | Keep. |
| Resumes and cover letters: edit, restore files | ✅ | ❌ ("Edit on the desktop" / "Desktop only" in place of the buttons) | ❌ | Local files | Done (2026-12-29). |
| Master resume import, candidate profile, experiences, projects | ✅ | ❌ | ❌ | Local files, desktop store | Editing stays on the desktop. A read-only profile view on the web would help the portfolio work. |
| Saved answers (reused on application forms) | ✅ (Candidate → Additional details) | ❌ | 🎛 | Desktop store | The web client already allows `list_answers` / `save_answer`; add a page. |
| Inbox tracking (Gmail check: replies, interview invites) | ✅ | 🎛 (Check inbox) | 🎛 | Chrome, Claude CLI | Keep. |
| Job-site profile sync (LinkedIn, Naukri…) | ✅ | ❌ | 🎛 | Chrome, Claude CLI | The web client already allows the requests; add a Job sites page to the web. |
| Work abroad (groups, verdicts, sponsor lists) | ✅ (Settings → Where to work) | ❌ | ❌ | Rust core `targeting.rs` | Settings stay desktop-only. Show each job's verdict (GO / REVIEW / HOLD / DROP) on web and phone job cards, read-only. |
| Agent activity, runs, logs | ✅ | ❌ | ❌ | Desktop | Keep desktop-only. |
| Hunt order: the match first, then fresh postings and the sites that answer (`crates/offerpath-core/src/agent/ranking.rs`) | ✅ | – | – | Desktop | New 2026-12-30. It moves a job by at most 10 points for its age and 5 for its site; thresholds and auto-approve still use the match alone. A site with 20 or more sent and no answer has half as many jobs read (at least 3), one that answers half as many again. The order the sites are searched in is unchanged. |
| Company scan: paste a careers link, list every matching role, score each one requirement by requirement (`docs/company-scan.md`) | ✅ | 🎛 (start) + 👀 (results, from synced data) | ❌ (results are synced and `GET /company-scans` is ready; no screen yet) | Public careers APIs (Oracle, Workday, Greenhouse, Lever, SmartRecruiters), Claude CLI; Chrome for SuccessFactors, iCIMS and unknown sites | Never applies: it makes a shortlist, no application and no apply run. Add a read-only phone screen. |
| Company scan: pick jobs, referral pack (note for the friend, shared or per-job resume, gaps → Learn plugins) | ✅ | 🎛 (pick, make the pack, edit the note) | ❌ | Claude CLI, local files (resumes) | Deleting a scan stays on the desktop. Resume files open on the desktop. |

## Applications

| Feature | Desktop | Web | Phone | Needs | Recommended change |
|---|---|---|---|---|---|
| Applications list with "needs you" count | ✅ | ✅ (reads synced data) | ❌ (Inbox shows what needs you; the full list is on desktop and web) | Synced data | A list to browse (new look); rows that wait for the user link to the review queue. Phone: replaced by the Inbox in the redesign. |
| Application review page | ✅ | 👀 + 🎛 | 👀 + 🎛 (Details from an Inbox card or an update) | Synced data, desktop for actions | Keep. Hide the buttons the web can't do (see Job hunt). |
| Record an interview ("Got an interview call") | ✅ | 🎛 | 🎛 | Desktop store | It fails while the desktop is offline, though the user may be on the phone right after the call. Queue it on the server and let the desktop pick it up. |
| Hunt funnel (found → applied → interviews → offers) | ✅ | ✅ | ✅ | Synced data | Keep. |

## Interviews and calendar

| Feature | Desktop | Web | Phone | Needs | Recommended change |
|---|---|---|---|---|---|
| Calendar: week time grid (default), month, agenda (interviews, preps, own events); the picked event beside it, interviews linked to their workspace | ✅ | ✅ | ❌ | Account | Redesigned on desktop and web (2026-12-29). Add a phone agenda view (`GET /calendar/events`); the API is ready. |
| Add / edit own events with reminders | ✅ | ✅ | ✅ (add a reminder, delete own events) | Account | Add to the phone with the agenda. Done on the phone (redesign, 2026-12-28). Editing an event stays on desktop and web. |
| Calendar: month, week, agenda (interviews, preps, own events) | ✅ | ✅ | ✅ (More → Calendar: four-week agenda) | Account | Done on the phone (redesign, 2026-12-28). |
| Link Google Calendar (secret iCal address) | ✅ | ✅ | ❌ | Account | Keep linking on desktop and web (copying the address needs a computer). |
| Add to Google Calendar | ✅ | ✅ | ❌ | Browser link | Add to the phone. |
| System notification before an interview | ✅ (a day before, an hour before) | ❌ | ✅ (push, when Firebase is set up) | Desktop running / FCM | Keep. |

## Interview prep

| Feature | Desktop | Web | Phone | Needs | Recommended change |
|---|---|---|---|---|---|
| Prep list, create a prep (job description, CV) | ✅ | ✅ | ✅ | Claude CLI or OpenAI key | Keep. |
| Interview workspace (one per interview: Overview, Learn first, Questions, Practice, Cheat sheet; `/interview/:id/:tab`, old prep addresses redirect) | ✅ | ✅ | ❌ (prep screens, with the Cheat sheet) | Account | Done 2026-12-29 (redesign change 3). Give the phone the same tabs. |
| Cheat sheet (key points, interview lines, best answers, questions to ask; printable) | ✅ | ✅ | ✅ (one tap from Today, Interviews and the prep; works offline; no Print) | Account | Done 2026-12-29, on the phone too (`lib/learn/cheat_sheet_page.dart`). |
| Weak answers (under 6) to Review | ✅ | ✅ | ✅ (server-side) | Learn plugin that teaches the topic | Done 2026-12-29: prep questions, mock reports, practice calls and rooms send the topic's lesson step to Review (`WeakAnswersService`). |
| Preps made by themselves for recorded interviews | ✅ | ✅ | ✅ | API (`AutoPrepService`) | Keep. |
| How you fit the job (Compare again) | ✅ | ✅ | ✅ | Claude CLI or OpenAI key | Keep. |
| Company brief and intro / HR questions (Write again) | ✅ | ✅ | ✅ | Claude CLI or OpenAI key | Keep. |
| Plan (focus areas, day by day) | ✅ | ✅ | ✅ | Claude CLI or OpenAI key | Keep. |
| Practice questions in sections, More questions | ✅ | ✅ | ✅ | Claude CLI or OpenAI key | Keep. |
| Grading line by line, stronger answer (typed) | ✅ | ✅ | ✅ | Claude CLI or OpenAI key | Keep. |
| Spoken answers | ✅ (OpenAI key, or Win+H) | 🔒 (typing works) | ✅ (OpenAI key, or the phone's dictation) | Mic, OpenAI key | HTTPS unlocks it on the web. |
| Learn first = the interview's **Learn track** (plugin lessons for what a plugin teaches, the prep's own AI-written lessons for the rest; `LearnTrackPanel`) | ✅ | ✅ | 👀 (`GET /playgrounds/tracks`; the phone still shows its own lesson list) | Account; Claude CLI or OpenAI key for the written lessons | Done 2026-12-29 (`docs/learn.md` "Learn tracks"). The interview workspace embeds `LearnTrackPanel` in its tab. Give the phone the track from the API. |
| Read in depth | ✅ (the track itself) | ✅ (the track itself) | ✅ (plugin lesson to read) | Account | Done on desktop and web: no classic Learn fallback. The phone's endpoint stays. |

## Interview practice

| Feature | Desktop | Web | Phone | Needs | Recommended change |
|---|---|---|---|---|---|
| Practice hub: two questions (who asks: AI, WhatsApp/Teams call, friend by link, same room; how long: 5, 15, 30 min), recent reports | ✅ | ✅ | ✅ (Interviews tab: next interview, Practise, Past practice) | Account | Done on desktop and web 2026-12-29 (redesign change 5). Give the phone the same two questions. Done on the phone (redesign, 2026-12-28). |
| One report shape (answer, score, line-by-line corrections, stronger answer, delivery notes) | ✅ | ✅ | ❌ | – | Done 2026-12-29 for mock interviews, practice calls, practice rooms and prep questions. Live practice has no grades yet. |
| Voice mock interview with camera coaching (length from the hub: 5, 15 or 30 min) | ✅ | 🔒 | ❌ | Mic and camera; Claude CLI or OpenAI key; OpenAI key for transcription | HTTPS unlocks the web. Still "to confirm for real" in WebView2 (`docs/mock-interview.md`). |
| Natural voice for the interviewer | ✅ | 🔒 | ❌ | OpenAI key (Realtime) | Keep optional; the system voice is the default. |
| Typed mock interview (prep's mock interview) | ✅ | ✅ | ✅ (typed or dictated, coding round too) | Claude CLI or OpenAI key | Keep. |
| Classic Interviews (readiness guide, ForgeRoutine sessions) | ✅ | ✅ | ✅ (Interviews → Practice by topic) | Claude CLI | Merge into the Practice hub (see "Features and flows to rethink"). |
| Practice call (friend on WhatsApp / Teams, feedback after your own answer) | ✅ (Windows) | 👀 (past calls and reviews) | 👀 (Interviews → Past practice: the review, only once the call ended) | System audio, mic, OpenAI key | Capture must stay desktop-only (hard rule). Add the read-only review to the phone. Capture must stay desktop-only (hard rule). Phone: the after-call review is done (2026-12-28). |
| Practice room (friend joins by link, live hints, feedback) | 🔒 | 🔒 | 👀 (Past practice: reviews of ended rooms) | HTTPS join page, mic, OpenAI key | Not usable anywhere today: the API can't make a room until `PRACTICE_ROOM_PUBLIC_URL` (an HTTPS address) is set. The hub now shows "A friend, by link" disabled with "Needs the HTTPS address" until it is (fixed 2026-12-29). Set up the domain first. Then add past-room reviews to the phone. Not usable anywhere today: the API can't make a room until `PRACTICE_ROOM_PUBLIC_URL` (an HTTPS address) is set. Set up the domain first. Then add past-room reviews to the phone. |
| Live practice (phone on the table, answers as the question is spoken) | ✅ | 🔒 (list, restart, typed questions work) | ✅ | Mic, OpenAI key (Realtime only, never Claude) | Keep. HTTPS unlocks listening on the web. |
| Voiceprint ("Your voice", threshold check) | ✅ | 🔒 | ✅ | Mic, speaker model download | Keep; one voiceprint per account. |
| Past practice (all modes, newest first, scores) | ✅ | ✅ | ✅ (one list: mocks, live practice, calls, rooms) | Account | Done on the phone (redesign, 2026-12-28). |

## Learn

| Feature | Desktop | Web | Phone | Needs | Recommended change |
|---|---|---|---|---|---|
| Learn home (goal, streak, continue, the next interview's track, the Review queue, plugins) | ✅ | ✅ | ✅ (Study tab, without the track card) | Account | Restyled 2026-12-29 to the canvas. |
| Learn tracks (each interview's lessons, progress, readiness; "Helps: <interview>" on every lesson; the workspace's Learn first tab) | ✅ | ✅ | ❌ (API ready: `GET /playgrounds/tracks`) | Account | New 2026-12-29. Readiness = practice questions and the track, half each: the side menu, the workspace header and Today. |
| SQL plugin (real PostgreSQL in a worker) | ✅ | ✅ | 👀 (read and predict) | Runs in the page (PGlite) | Keep. |
| GraphQL plugin (QuickJS in a worker) | ✅ | ✅ | 👀 (read and predict) | Runs in the page (QuickJS) | Keep. |
| REST, Testing and ORM (Prisma) plugins | ⏳ | ⏳ 👀 (read, "Open in the desktop app to run code") | ⏳ | Node helper (branch `worktree-agent-ab7c4054b2564d73a`) | Merge the branch. |
| JavaScript, TypeScript, Node, React, MongoDB plugins | ⏳ | ⏳ | ⏳ | In progress (branch `worktree-agent-a645ffc9ab143cef8`, not committed) | Run JS/TS in the page where possible, so the web can run them too. |
| Plugin library (install, remove, details, "Works offline") | ✅ | ✅ | ❌ (installed list only) | Account | Add install / remove to the phone. |
| Plugin install with downloads (Node, dependency packs) | ⏳ | ❌ | ❌ | Node helper | Desktop-only by nature. |
| Lesson steps with live checks | ✅ | ✅ | 👀 (read steps, predict steps; code steps pass only on desktop / web) | Runner in the page | Keep. |
| "I know this, test me" | ✅ | ✅ | ❌ | Runner | Keep. |
| Hint ladder: plugin hints, Explain the red check, bigger hint, approach, gated solution | ✅ | ✅ | 👀 (plugin hints; solution gate on the wrong-line fix) | Claude CLI or OpenAI key (daily cap on the key) | Keep. The tutor policy is binding. |
| Ask about this lesson | ✅ | ✅ | ✅ (through the assistant, code removed) | Claude CLI or OpenAI key | Keep. |
| Review my code | ✅ | ✅ | ❌ | Claude CLI or OpenAI key | Desktop and web only (needs passing code). |
| Explain it back / Practise saying it | ✅ | ✅ (speaking 🔒) | ✅ (Study → Explain it back picks an idea; spoken or typed) | Claude CLI or OpenAI key; OpenAI key for speech | Keep. A weak one becomes a Review card. |
| **One Review queue** for every mistake: lesson steps, prep answers under 6/10, mock answers under 6/10, practice call and practice room answers under 6/10, explain-it-back gaps, the old Recall cards (SM-2, review variants) | ✅ | ✅ | ✅ (Study → Review and Start my day: every source, also offline; a lesson's code step is read and predicted, and stays due for the desktop or the web) | Account | Done 2026-12-29 (`/review`, `GET /review/queue`), on the phone too. |
| Path (by goal, by interview, by plugin; the old Roadmap merged in) | ✅ | ✅ | ❌ | Account | Add a read-only path to the phone. The chosen skills are kept per device today; move them to the account. |
| Progress: one page (Learning: totals, interviews' readiness, skills, weak spots, five weeks, plugins; then the hunt's funnel) | ✅ | ✅ | ✅ (summary) | Account | Merged 2026-12-29: `/learn/progress` redirects to `/progress`. |
| Daily goal minutes | ✅ | ✅ | 👀 | Account | Let the phone change it (`PUT /playgrounds/goal`). |
| Missions | ✅ | ✅ | 👀 | Runs in the page | The `missions` plugin; see Today. |
| Classic Learn: technologies, concepts, concept tutor | ❌ (redirects to Learn) | ❌ (redirects to Learn) | 👀 (only from a prep lesson's Read in depth) | Claude CLI | Pages removed on desktop and web 2026-12-29; the phone's Read tab went 2026-12-28; tables and modules go at plan phase 8. |
| Classic Practice: exercises, projects, challenges (Monaco + sandbox) | ✅ | ✅ | ❌ | Sandbox worker on the server | Fold into Learn as plugins, or keep as one "Coding exercises" area. |
| Classic Recall (flashcards) | ✅ (cards in Review) | ✅ (cards in Review) | ❌ (removed: Study → Review) | Account | Merged 2026-12-29: schedules moved into the Review queue once per account; `/recall/*` read and grade those cards for older phones until phase 8. |
| Classic Routine | ✅ (inside Today) | ✅ (inside Today) | ❌ (removed: Today's plan) | Account | Remove; Today's Learn card replaces it. Phone: done (2026-12-28). |
| Roadmap and onboarding | ✅ (onboarding; `/roadmap` redirects to Path) | ✅ (same) | ❌ (the reading list went with the Read tab) | Claude CLI | Roadmap merged into Path 2026-12-29. |

## Assistant

| Feature | Desktop | Web | Phone | Needs | Recommended change |
|---|---|---|---|---|---|
| Ask Offerpath (answers, page context, Ctrl+J) | ✅ | ✅ | ✅ (the sparkle on every tab, and More) | Claude CLI or OpenAI key | Done on the phone (redesign, 2026-12-28). |
| Actions: add to today, add event, add prep question, open page, start lesson | ✅ | ✅ | ✅ (each change waits for Confirm, as on the desktop) | API checks each action | Keep. It can never apply, approve, change settings or delete. Phone: the confirm step is done (2026-12-28). |
| Speak a question | ✅ | 🔒 | ✅ | Mic, OpenAI key | HTTPS for the web. |

## Portfolio

| Feature | Desktop | Web | Phone | Needs | Recommended change |
|---|---|---|---|---|---|
| Edit the site's content (settings, projects, skills, experience, tools) | ✅ | ✅ | ❌ | Account | Keep on desktop and web. |
| Drafts from the profile, publish / unpublish | ✅ | ✅ | ✅ | Synced profile | Keep. |
| Contact messages inbox, push for new messages | ✅ (unread badge) | ✅ (unread badge) | ✅ (push) | Account, FCM | Keep. |
| Generate a project mockup image | ✅ | ❌ | ❌ | Claude CLI in the project folder, headless Chrome / Edge | Must stay desktop-only. |

## Settings

| Feature | Desktop | Web | Phone | Needs | Recommended change |
|---|---|---|---|---|---|
| AI: Claude models, OpenAI key (fallback), Learn's daily cap | ✅ | ✅ | ❌ | Account | Show on the phone which features the key unlocks, with a link to set it on the web. |
| Goal and learning | ✅ | ✅ | ❌ | Account | Allow small edits on the phone (target date, daily minutes). |
| Auto-apply | ✅ | ❌ | ❌ | CLAUDE.md rule | Must stay desktop-only. |
| Where to work (targeting, visa minimums) | ✅ | ❌ | ❌ | Rust core `targeting.rs` | Keep desktop-only. |
| Job sources, agent limits, resume options | ✅ | ❌ | ❌ | Desktop settings file | Keep desktop-only. |
| Claude and Chrome setup, first-run Setup page | ✅ | ❌ | ❌ | Claude CLI, Chrome | Desktop-only by nature. |
| Logs (view, clear, export) | ✅ | ❌ | ❌ | Local files | Desktop-only. |
| Appearance (theme; Learn dark by default) | ✅ | ✅ | ✅ (More → Settings → Appearance: Dark, Light, System, large text) | – | Done on the phone (redesign, 2026-12-28). |

## Account and devices

| Feature | Desktop | Web | Phone | Needs | Recommended change |
|---|---|---|---|---|---|
| Sign up / sign in | ✅ (Settings → Account) | ✅ | ✅ | API | Keep. |
| Pair a phone by QR code | ✅ (shows the code) | ❌ | ✅ (scans) | Desktop | Show the pairing code on the web too, so a phone can pair without the desktop. |
| Devices list, sign a device out | ✅ (Mobile app tab) | ✅ | ❌ | API | Keep; phone stays a client. |
| Downloads (Windows installer, Android APK) | – | ✅ | – | API | Keep on the web. |
| Sign out | ✅ | ✅ | ✅ | – | Keep. |

## Notifications and updates

| Feature | Desktop | Web | Phone | Needs | Recommended change |
|---|---|---|---|---|---|
| Notification list | ✅ (bell) | ❌ | ✅ (Inbox → Updates) | Synced notifications | Add a bell to the web; the web client already reads `notifications`. |
| System / push notifications | ✅ (system) | ❌ | ✅ (FCM, when configured; a morning "Your day is ready" that opens Start my day) | Desktop running / Firebase | Keep. |
| App updates | ✅ (signed auto-update, banner) | – (always the latest) | ✅ (APK update banner) | Updater key / downloads folder | Keep. |

## Offline

| Feature | Desktop | Web | Phone | Needs | Recommended change |
|---|---|---|---|---|---|
| Hunt data with no server (local-first store) | ✅ | ❌ | 👀 (last copy kept on the phone) | Desktop store | Keep. |
| Learn with no internet | 👀 (plugins run locally; progress needs the server) | ❌ | ✅ (day and plugin content kept, events wait in an outbox) | – | Add the same outbox to desktop and web. |
| Prep lessons with no internet | ❌ | ❌ | ✅ (opened lessons) | – | Keep phone-only. |
| Learning while the desktop is off | ✅ | ✅ (AI on the OpenAI key) | ✅ (AI on the OpenAI key) | OpenAI key | Keep. |

---

## Gaps worth closing

Most useful first:

1. **Set up the HTTPS domain.** One Traefik hostname unlocks the practice room on every surface (today no room can be made at all), and on the web: voice mock interviews, live practice, the voiceprint, spoken answers and speaking to the assistant.
2. **Web: approve email applications.** Done: `get_application` asks the desktop for the exact email, and the review queue shows and edits it.
3. **Web: notifications bell.** The web shows no alerts at all; the data is already synced.
4. ~~**Phone: calendar agenda and own events.**~~ Done 2026-12-28 (More → Calendar). The API is ready (`/calendar/events`, `/calendar/reminders`); the phone shows only interviews on Today.
5. ~~**Phone: reviews of practice calls, practice rooms and voice mocks, in one Past practice list.**~~ Done 2026-12-28 (Interviews → Past practice). The web already shows practice call reviews; the phone shows none.
6. **Web: queue, saved answers and job sites.** The web client already allows these desktop requests (`list_queue`, `list_answers`, `sync_platform_profile`…); only the pages are missing.
7. ~~**Web: hide the hunt buttons it can't do** (save, analyse, delete a job; notes; editing resumes and cover letters; restoring files).~~ Done 2026-12-29: `HuntClient.can`; hidden or "Desktop only".
13. **Queue hunt requests while the desktop is offline** (approve, apply, record an interview), shown in "Waiting for your desktop" with Cancel like the AI work. Today they fail at once.
8. **Phone: plugin library and path.** Install / remove plugins and see the path for the next interview, so the phone plans the day too.
9. **Record an interview while the desktop is off.** Queue it on the server so the prep starts at once.
10. ~~**Mission medals synced to the account,** so desktop and web count as one.~~ Done 2026-12-28: medals are kept with step progress on the server.
11. ~~**Assistant on every phone tab,** not only Learn.~~ Done 2026-12-28.
12. **Pairing a phone from the web,** without the desktop.

## Surprises found while checking

- **(Fixed) The web couldn't approve email applications.** The review page takes the email draft from `detail.email`. The desktop builds that, but the web client (`apps/web/src/hunt-client.ts`, `get_application`) doesn't, so the page says "The email is still being prepared." and "Approve & Send email" stays disabled. The phone is fine: it approves and the desktop builds the email.
- **Practice rooms can't be made anywhere yet.** `PRACTICE_ROOM_PUBLIC_URL` (HTTPS) isn't set up (`docs/deploy.md`), so the create screen refuses, on the desktop too. ~~The Practice hub offered "Send a call link" anyway.~~ Fixed 2026-12-29: "A friend, by link" says "Needs the HTTPS address" and stays disabled until the server's `/practice-rooms/ready` reports `publicUrl`.
- ~~**The web shows buttons it can't do.**~~ Fixed 2026-12-29: the hunt pages ask `useCan(command)` and hide or replace what the web can't run; `get_settings` is no longer asked for on the web.
- **The web has no notifications at all.** No bell and no list, though the client reads the synced `notifications`.
- **The web client allows requests no web page uses:** `list_queue`, `remove_queued_task`, `clear_queue`, `list_answers`, `save_answer`, `list_platform_profiles`, `sync_platform_profile`, `queue_profile_updates`, `answer_platform_questions`.
- **Three nav entries for interviews** on desktop and web: Interviews (classic), Interview prep, Interview practice. The redesign made it one Interviews group: a workspace per interview and Practice (2026-12-29); classic mock interviews remain in the palette.
- ~~**Daily mission medals** live in each browser's `localStorage`, so the desktop and the web app keep separate counts.~~ Fixed 2026-12-28: missions are a Learn plugin and their medals are on the account (old localStorage medals are imported once).
- **Two redirect-only routes** on both apps: `/live-practice` and `/practice-call`.
- **The web's "Get the apps" item** links to `/settings?tab=downloads`, so it never shows as the active page.
- **`docs/plan.md` section 5.1 is out of date**: for example, the web now has the AI settings tab, and the phone mock interview is typed or dictated, not only spoken.
- **`main` in the `offerpath` folder has no common history with `profile-sync-same`** (`git diff main...profile-sync-same` finds no merge base), and `main` is at v0.8.0. Worth checking before the next merge or release.

## Must stay desktop-only

| Feature | Why |
|---|---|
| Running hunts, apply runs, inbox checks, profile sync, resume generation | They need the Claude CLI and the user's own Chrome with their sign-ins. Web and phone only send requests, which the desktop runs through the same code as its own buttons. |
| Approval gating | CLAUDE.md: approval gating lives in the Rust core and is never weakened; every remote action goes through the dispatcher. |
| Auto-apply settings | CLAUDE.md: only the desktop's own settings screen can turn it on; the phone and web have no settings command. Email applications are never auto-approved. |
| Work-abroad decisions and settings | CLAUDE.md: Claude reports, `targeting.rs` decides; visa, permit and pay answers never cross a border; auto-apply needs a clear "open to you". This logic is in the Rust core. |
| Practice call capture | CLAUDE.md hard rule and technical reason: it hears another app's sound (WASAPI, Windows). It must never become a live interview-answering tool: nothing about a question shows before the user has answered. Only the after-call review may go elsewhere. |
| Running learning AI jobs | The desktop's Claude CLI runs them with no tools, in an empty folder, with no Chrome and no `--resume`, never through the hunt dispatcher. |
| Node plugins' code runs | They need the Node helper process and its downloads. |
| Portfolio mockups | Claude CLI reads a local project folder, then a headless Chrome / Edge renders the PNG. |
| Job sources, agent, Claude and Chrome settings, logs, master resume, local files | They are the desktop's own files and settings. |

Two more rules shape every surface: **live help only inside a practice room** (hints only while a friend who joined by the room link is connected; never on WhatsApp, Teams or system audio), and the **tutor policy** (no code below SHOW_SOLUTION, on every surface).

---

## Features and flows to rethink

The redesign may change flows and features. Each row: what overlaps or is clumsy, a one-line recommendation, and the reason. Every recommendation keeps the CLAUDE.md rules.

### Features that overlap

| What | Recommendation | Why |
|---|---|---|
| Classic Learn (technologies, AI-written concepts) vs the new plugin Learn | **Done (2026-12-29)** on desktop and web: classic Learn's pages redirect to Learn; topics no plugin covers stay the prep's own lesson in the Learn track, or "Ask Offerpath to teach it". Tables and modules go at plan phase 8. | Two Learns confuse the user; classic Learn is already hidden in the palette, and its data is wiped at phase 8. |
| Classic Recall vs Learn's spaced review | **Done (2026-12-29)**: one Review queue for every mistake (lessons, prep, mocks, explain it back, practice, Recall), Learn's SM-2. | Both are spaced review of the same skills; two queues split the habit. |
| Classic Routine vs Today's Learn card | **Remove** the Routine. | Today's Learn card already builds the day (mission, unfinished step, reviews, interview lessons). |
| Roadmap vs Learn's Path by goal | **Done (2026-12-29)**: `/roadmap` redirects to Path, which gained "By interview". | Both answer "what should I learn next for my goal"; Path is based on real plugin lessons. |
| Progress page vs Learn progress | **Done (2026-12-29)**: one Progress (`/progress`) with Learning, then the Hunt funnel. | Today the user has two progress pages with different numbers. |
| Classic Practice (exercises, projects, challenges) vs plugin code steps | **Move** good exercises into plugins (for example a "Coding exercises" plugin on the server sandbox). | One way to write and check code. |
| Prep's "Learn first" lessons (AI-written) vs Learn plugin lessons | **Done (2026-12-29)**: Learn first is the interview's Learn track: plugin lessons where a plugin teaches the topic, the prep's own lesson only where none does; done from plugin progress; it adds to the interview's readiness. | The same topic is taught twice in two styles, and progress isn't shared. Plugin lessons have real checks. |
| Prep practice questions vs plugin `questions.md` | **Merge** in the prep: show the plugin's questions in that topic's section. | One question bank per topic. |
| Four practice modes + classic Interviews + prep questions | **Simplify** to two doors in the Practice hub: **With Offerpath AI** (voice or typed mock, one setup) and **With a friend**. Remove classic Interviews; move its readiness guide into the hub. | Six ways to practise, in three nav entries (Interviews, Interview prep, Interview practice), is too many. |
| With a friend: practice room vs practice call vs live practice | **Simplify**: once HTTPS exists, make the practice room the default friend mode; keep practice call under "Friend on WhatsApp or Teams (desktop)", and live practice under "Phone on the table". Keep each mode's own rules unchanged. | The room is the only mode allowed live hints (with a joined, informed guest); practice call must stay feedback-after-answer only; live practice runs on the OpenAI key only. Merging them into one mode would break these rules, so only the menu changes. |
| Phone's 8 Learn tabs (Learn, Review, Interview prep, Interviews, Live practice, Routine, Recall, Read) | **Done (2026-12-28):** Study (Learn, Review, Explain it back, interview questions) and Interviews (preps, practice, Past practice) are tabs of their own; Routine, Recall and Read are gone. | Eight scrolling tabs hid the important ones; three were classic Learn. |
| Old routes that redirect (`/live-practice`, `/practice-call` → the hub) | **Remove** after one release; keep only the session pages (`/live-practice/:id`, `/practice-call/:id`). Check notification links first. | They exist only for old links. |
| Web "Needs you" vs Applications vs Today | **Merge** "Needs you" into Applications as its first filter, and put the agent card on Today. | Three places show the same waiting applications. |
| Desktop "Hunt overview" (`/hunt`), Agent page, Today's agent panel | **Merge** the overview into Today and the Agent page. | The overview is reached only from the section header and the palette. |

### Flows with too many steps

| Flow | Recommendation | Why |
|---|---|---|
| Practise for a prep: prep → Practise → hub → AI or partner → sub-mode → setup | **Simplify**: one "Practise now" button that starts the last mode used for that prep, with "Other ways" next to it. Partly done 2026-12-29: the workspace's Practice tab asks who and how long in place, so it is two choices, then start. | Four or five clicks before the first question. |
| Everything that needs the OpenAI key (live practice, room captions, call transcription, spoken answers, natural voice, fallback when the desktop is off) | **Simplify**: one "OpenAI key" card that lists what it unlocks and its status, shown where a feature needs it. | Today each feature fails in its own words when the key is missing. |
| Acting from web or phone while the desktop is off | **Simplify**: grey out remote actions with "Your desktop is offline" before the tap, not after. | The user taps, waits, then sees an error. |
| Installing Node plugins (Node download, packs) | **Simplify**: install by itself on the first open of a lesson, with progress. | A separate library step before the first lesson. |
| Speaking on the web over plain http | **Fix** with HTTPS; until then say up front that typing is the only way here. | It falls back without saying why. |

### Hard to find or rarely used

| What | Recommendation | Why |
|---|---|---|
| Classic Learn, Candidate profile, Resumes, Setup (desktop) | **Move** profile and resumes into one "Profile" page in the sidebar; Setup into Settings. Classic Learn goes (above). | Today they are only in the command palette. |
| Assistant on the phone | **Done (2026-12-28):** on every tab. | It was only on the Learn tab. |
| "Your voice" setup | **Move** into the live practice start flow, as its first step when no voiceprint exists. | It is a separate page users must find first. |
| Saved answers | **Move** next to application questions ("save this answer"). | Users meet them while answering, not in a menu. |
| Daily mission medals | **Keep**, synced (done 2026-12-28). | Separate counts per device made the medals feel random. |
| The web's "Get the apps" item | **Keep**, but highlight it correctly (it links to `/settings?tab=downloads` and never shows as active). | Small polish. |

## The phone after the redesign (2026-12-28)

The phone does three jobs: **approve, study, practise** (the redesign's change 7). Tabs: **Today · Study · Interviews · Inbox · More**.

| Tab | What it holds |
|---|---|
| Today | "Your day · 10 min" and the gold **Start my day**: Needs you, then Review, then one weak answer, then a short lesson, played as a list (`lib/logic/day_plan.dart`, built on the phone from the applications, `GET /playgrounds/today`, `GET /review/queue` and the preps). The next interview with readiness, weak answers and its **Cheat sheet**, the streak, applied today, one line about the desktop's agent. |
| Study | **Review** (every source in one queue) and Explain it back side by side, today's mission, Keep reading, the track for the next interview, the plugins' interview questions, the plugins and Progress. |
| Interviews | The next interview (readiness, weak answers, Open prep, Cheat sheet), the others coming up, All preps, Practise (live practice, mock interview, practice by topic) and **Past practice**: mock interviews, live practice, and practice call and room reviews once they ended. |
| Inbox | Approvals **one at a time** (Approve, Details, Reject; after a decision the card says what happened and **Next** brings the next one), form questions answered in place, manual steps, then updates (the desktop's notifications). Filters: All, Approve, Questions, Updates. Buttons are disabled with "Your desktop is offline" before the tap. |
| More | Ask Offerpath, Calendar, Progress, Portfolio, Run on your desktop (agent, start a hunt, apply from a link, check Gmail), Queue, Job sites, Saved answers, Settings (Appearance, Morning reminder, this device, sign out), About. |

- **Morning notification:** once a day between 07:00 and 11:00 (Settings → Morning reminder, on by default) the background check shows "Your day is ready · 10 min". Tapping it opens Start my day, which waits for **Start**; it never plays by itself. A server notification with `linkPage: 'start-my-day'` opens the same screen.
- **Cheat sheet:** the same content and order as the desktop's tab, only from what the prep holds (`lib/logic/cheat_sheet.dart`). A best answer says whether it is "Your answer" or "A stronger version of your answer". The prep on the phone shows at once and the newest one replaces it; with no internet it stays, with when it was saved.
- **Review:** Study's count, Today's plan and Start my day read one list, `LearnHomeController.dueReviews()`. Cards are graded as on the desktop (`docs/learn.md`, "On the phone"). A grade given offline waits on the phone and is sent once.
- **Left the phone:** the jobs list, job detail and the full applications list (desktop and web keep them), the classic Routine, Recall and Read tabs.
- **Unchanged rules:** no settings command for auto-apply (More says those settings live on the desktop); approvals are requests the Rust core gates; practice calls are heard only on the desktop and their review shows only after the call; the tutor policy holds in Study.
