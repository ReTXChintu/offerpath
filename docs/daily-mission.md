# Daily mission

One 10-15 minute problem a day, first thing on Today. It replaces the long list of overdue lessons, which is still there under "More to learn, if you feel like it".

- **Problem first.** No start button and no lesson up front: the checks run by themselves 0.7 s after the last key. The idea behind a mission is named after silver, or on request.
- **Medals.** Bronze: it works. Silver: it also reaches the harder goal (speed, usually). Gold: again, three days later or more, from an empty editor and without help.
- **No debt.** A missed day leaves nothing behind. "Give me another one" swaps the mission, no questions asked.
- **Content** is in `packages/learn/src/features/mission/missions.ts`, from the user's own apps. Each mission has a `firstTry` that must win bronze but not silver, and a `solution` that must win both; `missions.test.ts` runs them all. Add missions there.
- **Running code.** QuickJS (WebAssembly) in a worker, because the webview's CSP forbids `eval`. It has no network, files or page, and cuts off endless loops. Nothing goes to the server.
- **Progress** is in `localStorage` (`offerpath.missions.v1`) on this computer, and is not synced.
