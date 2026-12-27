---
id: spendlog-worst-week
title: The most expensive week
order: 5
group: SpendLog
minutes: 12
interviewWeight: 2
topics: [problem solving, sliding window]
---

## step mission
title: The most expensive week
kind: code
lang: javascript
check: tests
medals: true
minutes: 12

### concept
**Sliding window.** When neighbouring answers share most of their work, don’t redo it. Slide: add what comes in, subtract what goes out.

That turns more than a billion additions into 80,000. And start your "best so far" from a real answer: starting at 0 breaks as soon as everything is negative.

### interview
Listen for "in a row", "substring", "subarray", "within the last N". That is a window.

### task
SpendLog wants to tell you about your worst week ever. Not Monday to Sunday: any days in a row.

Write `worstStretch(spent, days)`. `spent` is one amount per day. Return the highest total of `days` days in a row. With fewer days than that, return the total of all of them.

### hints
1. Day 1–7 and day 2–8 have six days in common. Are you adding those up again?
2. Moving one day on changes the total by exactly two numbers. Which ones?
3. Keep one running total: add the new day, subtract the day that fell out, remember the highest. Start "highest" at the first full stretch, not at 0.

### why
The idea behind it: **sliding window**.
