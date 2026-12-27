---
id: trippin-free-time
title: When are we actually free?
order: 3
group: Trippin
minutes: 14
interviewWeight: 2
topics: [problem solving, intervals, sorting]
---

## step mission
title: When are we actually free?
kind: code
lang: javascript
check: tests
medals: true
minutes: 14

### concept
**Merging intervals.** Sort by start time and everything that can overlap ends up next to each other. Then one walk with one number, "busy until", is enough.

The trap is a short plan inside a long one: take the **maximum** end, not the latest one you saw.

### interview
Meeting rooms, calendar bookings, "merge intervals": sort by start, keep the running end.

### task
Six friends added plans to the same day in Goa, and they overlap. Someone asks: "So when is there time for the beach?"

Write `freeTime(plans, from, to)`. `plans` are `[start, end]` in minutes, in any order. Return the free `[start, end]` gaps between `from` and `to`.

### hints
1. It is hard because the plans are in any order. What if they weren’t?
2. Sort by start. Then walk through them and remember one number: until when is everyone busy?
3. If the next plan starts after `busyUntil`, that is a gap. Then set `busyUntil = Math.max(busyUntil, end)`.

### why
The idea behind it: **merging intervals**.
