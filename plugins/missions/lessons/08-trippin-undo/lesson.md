---
id: trippin-undo
title: Undo the undo
order: 8
group: Trippin
minutes: 13
interviewWeight: 2
topics: [problem solving, stacks]
---

## step mission
title: Undo the undo
kind: code
lang: javascript
check: tests
medals: true
minutes: 13

### concept
**Stacks.** Last in, first out: that is a stack, and an array with `push` and `pop` is one.

Undo is two of them facing each other. Every step moves the current value onto one pile and takes the new one off the other. A new change throws the future away, because it no longer follows from the present.

### interview
Matching brackets, "next greater element", browser back and forward: all stacks.

### task
You drag the fort to Tuesday, undo it, then drag the museum to Friday. Now "redo" brings back the fort and the plan is a mess.

Write `createHistory(first)`. It returns `{ now(), change(next), undo(), redo() }`. `undo` and `redo` return the current value, also when there is nothing to undo. A new change clears everything that could be redone.

### hints
1. Which change do you undo first: the oldest, or the newest?
2. Two piles: "past" and "future". Undo moves one step from past to future. What does redo do?
3. On `change`: push the current value on `past`, set the new one, empty `future`. For silver: if `past` is longer than 100, drop its first.

### why
The idea behind it: **stacks**.
