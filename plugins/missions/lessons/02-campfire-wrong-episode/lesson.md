---
id: campfire-wrong-episode
title: Every button plays the last episode
order: 2
group: Campfire
minutes: 8
interviewWeight: 2
topics: [problem solving, closures]
---

## step mission
title: Every button plays the last episode
kind: code
lang: javascript
check: tests
medals: true
minutes: 8

### concept
**Closures.** A function remembers the **variables** around it, not the values they had when it was made.

`var` gives the whole function one shared variable, so all buttons look at the same one, after the loop has finished with it. `let` and `const` make a fresh variable per round, so each button keeps its own.

### interview
A classic JavaScript question, usually with `setTimeout` in a loop. Say "all callbacks share one binding" and you have answered it.

### task
A friend opens a season with 8 episodes and presses episode 1. The finale starts. They press episode 3. The finale again.

Find out why and fix `makeButtons(episodes, play)`. Each button must play its own episode.

### hints
1. When does the code inside `press` run: while the loop runs, or long after it?
2. By the time someone presses, the loop is over. How many variables called `episode` are there: one, or one per button?
3. `var` makes one variable for the whole function. `let` and `const` make a new one each time round the loop.

### why
The idea behind it: **closures**.
