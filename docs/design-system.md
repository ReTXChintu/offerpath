# Design system

Offerpath's look for the desktop and web apps: "night ink, one blue, a little gold". The approved design is the "Offerpath redesign" canvas (claude.ai artifact `LU5rRhdnxmDZaZo2rJ38c7`: Foundations, Components, the shared parts and each screen). Everything here lives in `packages/ui` (`src/styles.css` and `src/components/`). The phone (Flutter) has its own copy of the tokens (see **Phone** below).

## Rules

- **Dark first.** Dark is the default theme; light has the same tokens. The user picks Dark, Light or "Match the system" in Settings → Appearance (and in the palette).
- **Full width.** Pages use the whole window with grids and side columns; no centred max-width column (only modals, toasts and short empty states are centred). Side padding is `--page-pad-x`: 32 px on desktop, 16 px on phones.
- **Gold means "needs you".** `--highlight` (#FFD34D) is only for what waits for the user's action, the streak and focus marks. **In light, gold is never text**: it is a background or highlight only; text that says "needs you" uses `--needs-you-text` (gold in dark, dark text in light).
- **Never colour alone.** Scores show a number and a word (`ScoreChip`: "6/10 Almost").
- **Plain words.** Short sentences; factual headings ("Interview today at 16:00").
- All text at least 4.5:1 on its surface; every control has the focus ring (2 px primary, 2 px gap) and is at least 36 px tall (44 by default).
- Every secret field uses `PasswordInput` (the show/hide eye, "Show password" / "Hide password").

## Tokens (CSS custom properties)

| Token | Dark | Light | Use |
|---|---|---|---|
| `--bg` | #0B0E15 | #F4F6FA | page ground |
| `--surface` | #121722 | #FFFFFF | cards, side menu |
| `--surface-2` | #181E2B | #F0F3F8 | wells, inputs, rows |
| `--elevated` | #1D2434 | #FFFFFF + shadow | menus, modals, toasts |
| `--border` / `--border-strong` | #262E3F / #364055 | #E0E5EE / #C9D1DE | lines / inputs |
| `--text-primary` | #EDF0F6 | #0F1626 | titles, text |
| `--text-body` | #CED5E1 | #2A3446 | long reading text |
| `--text-secondary` | #A9B2C3 | #465166 | secondary text |
| `--text-muted` | #8A95A8 | #5D687C | hints, captions |
| `--primary` | #7896F8 | #1F4FD8 | buttons, links, focus |
| `--on-primary` | #07102B | #FFFFFF | text on buttons |
| `--link` | #A3B8FA | #1F4FD8 | inline links |
| `--highlight` | #FFD34D | #FFD34D | gold backgrounds only in light |
| `--needs-you-text` | #FFD34D | #0F1626 | "needs you" as text |
| `--success` / `--warning` / `--error` / `--info` | #46B985 / #EBA640 / #F0716F / #56B8DC | #13774A / #9A5208 / #C2323A / #0B6E87 | states; each has a `-subtle` background |
| `--code-bg`, `--code-keyword`, `--code-function`, `--code-comment` | | | editor and code blocks |

Brand constants: `--brand-blue` #1F4FD8 (the logo, light buttons) and `--brand-gold` #FFD34D.

Radius: `--r-sm` 6 (chips, badges), `--r-md` 10 (controls), `--r-lg` 14 (cards), `--r-xl` 20 (modals, the palette), `--r-full`. Spacing: 4 px steps (`--sp-1` … `--sp-10`; utilities `.g1`–`.g7`, `.p1`–`.p7`, `.mt1`…). Elevation: 0 page, 1 card (`--surface`), 2 menu (`--shadow-md`), 3 modal (`--shadow-lg`); in dark, higher is lighter.

Controls: `--control-h` 44 px, `--control-h-sm` 36 px. Shell: `--side-menu-w` 248 px, `--ask-panel-w` 380 px.

## Type

Fonts are bundled with `@offerpath/ui` through `@fontsource-variable` (the desktop's CSP and offline use rule out a CDN): Space Grotesk (`--font-display`) for titles and numbers, Inter (`--font-ui`) for reading, JetBrains Mono (`--font-code`) for code.

| Class | Size | Font |
|---|---|---|
| `.t-display` | 36/44 600 | Space Grotesk |
| `.t-h1` (page title) | 28/36 600 | Space Grotesk |
| `.t-h2` (section) | 20/28 600 | Space Grotesk |
| `.t-h3` (card title) | 16/24 600 | Inter |
| body, `.t-body` | 15/24 400 | Inter |
| `.t-small` | 13/20 | Inter |
| `.t-eyebrow` (label) | 12/16 600 caps | Inter |
| `.t-code` | 13/22 | JetBrains Mono |
| `.t-metric`, `.t-metric-lg` | 26, 44 | Space Grotesk |

**Large text.** Every font size in the stylesheets is `calc(Npx * var(--text-scale))`; Settings → Appearance → Large text sets `<html data-text="large">` (scale 1.15, controls 48 px). Write new font sizes the same way. Inline `fontSize` numbers don't scale: prefer classes.

## Theme handling

`ThemeProvider` (inside `UiProvider`) reads `localStorage` (`offerpath.theme`: `dark` | `light` | `system`; `offerpath.textSize`: `normal` | `large`) and writes `data-theme` and `data-text` on `<html>`. `useTheme()` gives `preference`, `resolved`, `setPreference`, `textSize`, `setTextSize`. `applyAppearance()` applies a stored choice before React renders. `color-scheme` follows the theme, so native controls and scrollbars match.

## Components

Import from `@offerpath/ui`; the stylesheet once at the root (`import '@offerpath/ui/styles.css'`).

**Basics:** `Button` (primary, secondary, ghost, subtle, danger, success, highlight = gold "Start my day"; sizes xs/sm/md/lg; `loading`), `IconButton`, `Field`, `Input`, `PasswordInput`, `Textarea`, `Select`, `Checkbox`, `Switch`, `SegmentedControl`, `TagInput`, `LinesInput`, `Badge` (`highlight` = "Needs you"), `Tag`, `Chips`, `Kbd`, `Dot`, `Card`, `Panel`, `Stat`, `KeyValue`, `Alert`, `ProgressBar`, `CircularProgress`, `MatchScore`, `Table`, `Tabs`, `Menu`, `Popover`, `Tooltip`, `Dialog`, `ConfirmDialog`, `EmptyState`, `toast()` + `Toaster` (with one `action`, e.g. Undo), `Icon` (with `queue`, `review`, `flag` from the side menu).

**Redesign building blocks** (for the screen work):

| Component | What it is |
|---|---|
| `PageLayout` | A page: eyebrow, title, subtitle, actions, then the body at full width, or a main column plus `side` column (drops under it below 1100 px). |
| `SidePanel` | A card for a side column: eyebrow (`eyebrowTone="needs-you"` for gold), title, action; `tone="focus"` (blue outline) or `"dashed"`. |
| `CardList` | A list of cards worked by keyboard: J/K or arrows move, Enter opens, each action's letter runs it (A approve, E edit, R reject). Actions run **one at a time** (the review queue). `global` listens on the window, ignoring typing and dialogs. |
| `ScoreChip` | "9/10 Strong", "6/10 Almost", "3/10 Missed" (`scoreLevel()` decides). |
| `MatchChip` | "86 match". |
| `CountBadge` | A gold (needs you) or grey count. |
| `StepProgress` | "Step 3 of 5" as segments. |
| `CorrectionRows` | An answer corrected line by line: ✓ / ~ / ✗, the line (struck, with the better one), a note. |
| `StepPlayer` | Plays steps one after another ("Start my day"): progress, the current step's content, Next / Skip / Back, the list of steps beside it. Controlled (`current`, `done`); `exitLabel` names the exit ("Stop for now"). |
| `SurfaceNotice` | "Open in the desktop app", "Needs HTTPS" or "Waits for your desktop", as a dashed card or a `compact` pill. |
| `OfflineStrip` | The strip under the web menu while the desktop is away. |
| `SettingsLayout` | Settings as one page: "Find a setting", the section list, every section (`desktopOnly` adds the "Desktop only" badge; `aliases` keep old `?tab=` links). |
| `AppearanceSettings`, `ThemeSelect`, `TextSizeSelect`, `ThemeToggle` | Theme and text size. |
| `AppShell`, `Sidebar`, `SidebarBrand`, `NavGroup`, `NavItem`, `TopBar`, `TopMenu`, `SubNav`, `StatusPill`, `CommandPalette` | The shells (below). |

## The shells

**Desktop** (`apps/desktop/src/shell/`): the side menu in five groups (Today and Calendar; Hunt: Review queue, Applications, Jobs, Job sites; Interviews: a row per upcoming interview with its readiness %, then Practice; Learn: Learn, Review, Exercises, Path; You: Progress, Portfolio), Agent and Settings at the bottom, Ask Offerpath (Ctrl+J) at the top. The top bar: the page's name, the Ctrl+K search, the live agent pill (`AgentPill` from `@offerpath/hunt`, with pause and stop), Claude's state, sync problems, alerts.

**Web** (`apps/web/src/shell/`): the top menu (Today, Learn, Interviews, Hunt remote, Calendar, Portfolio), the current place's pages in a row under it (`SubNav`), the desktop's online/offline pill, Ask and the account menu; the offline strip while the desktop is away. Desktop-only addresses render `SurfaceNotice kind="desktop"`.

**Ask Offerpath** is a side panel (`AssistantProvider` in `@offerpath/learn`): it knows the page (`useAssistantScreen`) and every change it proposes waits for Confirm (`docs/assistant.md`). The shell gives up `--ask-panel-w` while it is open.

**Command palette** (Ctrl+K): groups Go to, Hunt, Interviews, Learn, You, Do, Appearance, More; the last row asks Offerpath about what was typed (`ask` prop).

## Screen patterns

**Today and "Start my day"** (`@offerpath/learn`, `features/today/`). The page title is the day's most pressing fact, plain (`DayPlan.heading`: "Interview today at 16:00", "3 things need you"), with the date and time as the eyebrow. The main column starts with the plan card: "Your day · 35 min", a numbered row per step (gold number for Needs you), and the gold `highlight` button "Start my day" (later "Continue my day"). Pressing it swaps the card for the `StepPlayer` in place: each step lists its items with Open, the step's own main button, Done / Skip / Back and "Stop for now". The side column holds the next interview (`SidePanel tone="focus"`, gold eyebrow, readiness bar, Open workspace) and per-surface panels (the web's "Waiting for your desktop", the desktop's morning reminder time). Under the plan: Coming up, Goal and streak (a gold ring for today's minutes), the agent (desktop) or the hunt's count (web), then Learn's card.

- The plan comes from the API (`GET /today/plan`, `buildDayPlan` in `@offerpath/playgrounds`), the same on every device; the place in it is saved per day (`PUT /today/plan/progress`), so stopping on the desktop and continuing on the web works.
- **`DayBar`**: while the day plays, every other page shows a slim blue bar under the menu ("Your day · step 2 of 4: Review", Back to my day). Shells put it in `AppShell`'s `banner` and hide it on Today.
- Approvals are only linked from the plan (each opens its own page); nothing is approved from Today.
- The morning notification (desktop, Today → Morning reminder, default 08:30) brings the app to `/?day=open`, which focuses Start my day. It never starts the day.

**Calendar** (`features/calendar/CalendarPage.tsx`). The title is the range ("21 – 27 December"); the actions are previous / Today / next, the view switch (Week first, then Month and Agenda) and Add event. The week is an hour grid across the full width (`calendar-grid`: 08:00–20:00, stretched to fit; `layoutDay` puts overlapping events side by side; today's column tinted gold). Colours: **gold** interviews and preps, **blue** the user's own events, **grey** Google Calendar (shown, never edited), always with a legend. A picked event opens in the side panel (not a dialog); with nothing picked the panel shows the next interview. Interviews lead to their workspace ("Open the workspace", or "Make a workspace for it").

**Desktop-only actions on the web.** Pages ask the surface before showing an action: the hunt pages use `useCan(command)` (`HuntClient.can`, the web client answers from what it can actually run). An action the web can't do is hidden when the page still makes sense without it (Save, Analyze, "I know this"), or replaced by `SurfaceNotice kind="desktop" compact` where the user would look for it ("Edit on the desktop"). Never show a button that fails with "only in the desktop app".

**Waiting for your desktop** (web). The offline strip's action is "N tasks waiting", opening a dialog; web Today lists the same in a side panel. Each row: what waits, since when, Open and Cancel (`GET /desktop/waiting`, `POST /desktop/waiting/:kind/:id/cancel`).

**View-only settings.** A desktop-only setting shown elsewhere is a `SidePanel` with the eyebrow "View only", one plain sentence of what it does, and `SurfaceNotice compact` "Change them in the desktop app"; no switches, no inputs (auto-apply on the web's review queue).

**Portfolio.** `PageLayout` (eyebrow You), the counts as a stat strip of seven tiles, the overview's panels in a two-column grid; a Messages button with the gold unread count.

## Names and addresses

The renames of the redesign (old addresses redirect, keeping the query): coding Practice → **Exercises** (`/exercises`, was `/practice`); Recall → **Review** (`/review`, was `/recall`; one queue for every mistake); Roadmap → **Path** (`/learn/path`, was `/roadmap`); Learn's progress → the one **Progress** (`/progress`, was also `/learn/progress`); classic Learn (`/learn-classic`, `/concept/:id`) → **Learn**; Interview practice → **Practice** under Interviews (`/interviews/practice`, was `/interview-practice`). A prep's page → the interview **workspace** (`/interview/:id/:tab`, was `/interview-prep/:id`); an interview's Learn track is its Learn first tab (`/learn/track/:id` redirects there). Hunt → **Review queue** is `/review-queue` (on the web it replaced "Needs you" at `/hunt`). `learnPaths` in `@offerpath/learn` has the new ones.

## Phone

The Flutter app (`apps/mobile`) mirrors the tokens in `lib/theme/theme.dart` and the parts in `lib/widgets/op.dart`.

- **Tokens:** `OpColors` (a `ThemeExtension`, read with `OpColors.of(context)`) has every colour above for dark and light (`OpColors.dark`, `OpColors.light`), including `needsYouText`, the `-subtle` backgrounds and `onHighlight`. `buildTheme(brightness)` maps them onto Material's `ColorScheme`, buttons, inputs, chips, the navigation bar and dialogs. Learn's `LearnTone` reads the same tokens.
- **Dark first.** `AppearanceController` (`lib/state/appearance_controller.dart`) keeps Dark (default), Light or "Match the system" and large text on the phone (`offerpath.theme`, `offerpath.textSize`), set in More → Settings → Appearance. Learn pages stay dark unless the user picked Light.
- **Large text** multiplies the phone's own text scale by 1.15 (`LargeText` in `lib/app.dart`), like the web's `--text-scale`.
- **Fonts** are bundled in `assets/fonts` (Space Grotesk 500–700 for titles and numbers, Inter 400–700 for reading, JetBrains Mono 400 and 700 for code; SIL Open Font License, the texts beside them), so the app looks the same offline. Text styles: `headlineSmall` is the page title (26, Space Grotesk), `titleLarge` a section (20), `titleMedium` a card title (16 Inter 600), `bodyMedium` reading (15), `bodySmall` secondary (13), `labelSmall` the eyebrow (12, caps).
- **Touch targets** are 44 px at least: buttons' `minimumSize`, `IconButton`, list rows, `MaterialTapTargetSize.padded`.
- **Gold** is `highlight`: the "Start my day" button (`HighlightButton`), needs-you outlines and the Inbox badge. As text it is `needsYouText` (ink in light). The theme test checks that no light text style is gold.
- **Never colour alone:** `ScoreChip` shows "7/10 Almost" (`scoreLevel()` / `scoreWord()` as on the desktop).

| Part (`lib/widgets/op.dart`) | What it is |
|---|---|
| `OpCard` | The card: surface, 1 px line, 18 px corners; `tone` plain, `focus` (blue line) or `needsYou` (gold line); optional `onTap`. |
| `Eyebrow` | The small caps label over a card; `needsYou` uses `needsYouText`. |
| `PageHeader` | A tab's header: optional line above ("Mon, 28 Dec · 09:40"), the title, a muted line beside it, an action (usually `AskButton`). |
| `AskButton` | The 44 px sparkle button that opens Ask Offerpath; on every tab's header. |
| `HighlightButton` | The gold button ("Start my day"). |
| `ProgressLine`, `StepSegments` | A 6 px bar; "Block 2 of 4" as segments (done green, current blue). |
| `ScoreChip`, `CountBadge`, `MetricTile` | "6/10 Almost"; a gold or grey count; a number over a label. |
| `LineRow`, `EndLabel` | A list row with a line under it and an end label. |

**Phone shell** (`lib/screens/shell_screen.dart`): five tabs, **Today · Study · Interviews · Inbox · More** (the redesign's change 7: the phone approves, studies and practises). The Inbox tab's gold badge counts approvals, form questions, manual steps and unread updates. Pages use 16 px side padding and the full width.


## The review queue

`ReviewQueuePage` (`@offerpath/hunt`): three columns, full width. Left: the `CardList` of what waits (new form questions first, then by match), "A step for you" and "Done today" (each opens its `Receipt`). Middle: the selected card: header with Reject · R, Edit · E, Approve · A; the match ring with ✓ / ~ lines; "CV that will be sent" and "Cover letter" side by side; an email application's exact email; the form answers table (on the form, needs you in gold, saved answers). Right: auto-apply rules (view only on the web), "After you approve", and the host's `aside` (the web's agent controls). A and R wait `undoMs` (4 s) with Undo in a toast, then run the core's command; one decision at a time. `surface="web"` swaps desktop-only actions for `SurfaceNotice`. `learnPaths` in `@offerpath/learn` has the new ones.
