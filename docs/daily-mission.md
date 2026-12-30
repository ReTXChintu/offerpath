# Daily mission

One 10-15 minute problem a day. It is first in Learn's routine, except on a day whose session is about a skill the best-match jobs ask for: then it comes last, as an extra ([`learn.md`](learn.md), "Today's Learn card"). Since 2026-12-28 the missions are a Learn plugin, `plugins/missions` (see [`learn.md`](learn.md) for the plugin format); the old mission engine, page and localStorage progress are gone.

- **Where it is.** Today's mission card (`features/mission/MissionCard.tsx`) and the routine's first line open the mission's step: `/learn/missions/<mission>/mission`. The old `/mission/<id>` URLs redirect there (`MissionRedirect`).
- **One a day, the same everywhere.** The API picks today's mission and keeps it on the learning day (`StudyDay.mission`), so the desktop, the web app and the phone show the same one. Mostly something new; every third day with a medal, a gold run on one that has had time to fade; when everything is done, whatever has a medal left to win (`packages/playgrounds/src/loop/daily.ts`). "Give me another one" (`POST /playgrounds/mission/swap`) swaps it, no questions asked. **No debt**: a missed day leaves nothing behind.
- **Problem first.** The checks run by themselves 0.7 s after the last key, in the app (QuickJS in a worker, offline). The idea behind a mission stays folded until silver, or until "Teach me the idea", which counts as help.
- **Medals** (`loop/medals.ts`), kept with the step's progress on the server, so every device counts the same:
  - Bronze: it works (every test green).
  - Silver: it also reaches the stretch goal (speed, usually).
  - Gold: silver again, three or more days after the first silver, from an empty editor (a gold run opens with the starter) and without help (no hint, AI rung, solution or idea).
- **Content.** One lesson per mission (`lessons/NN-<mission>/lesson.md`, grouped by app), one code step `mission` with `check: tests` and `medals: true`: the story and task, three hints, the idea (`### concept`) and the interview line, `starter.js`, `solution.js`, `tests.json` (named tests with their time limits; the silver goal is the `stretch` one) and `first-try.js` (wins bronze, not silver). `pnpm plugins:verify missions` proves every solution reaches silver, every first try gets bronze only and every starter fails. Add a mission by adding a lesson folder.
- **On the phone** a mission is read and predicted like any plugin code step, and passed on the desktop or the web app.
- **Old medals.** Medals that lived in a browser's localStorage (`offerpath.missions.v1`) are sent to the account the first time Learn loads there (`POST /playgrounds/missions/medals/import`, merged, never lowering a medal), with unsolved drafts moved to the plugin's drafts; then the key is removed.
- The plugin is installed for everyone and can't be removed, since Today relies on it.
