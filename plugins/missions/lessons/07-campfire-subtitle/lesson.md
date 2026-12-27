---
id: campfire-subtitle
title: The right line at the right second
order: 7
group: Campfire
minutes: 13
interviewWeight: 2
topics: [problem solving, binary search]
---

## step mission
title: The right line at the right second
kind: code
lang: javascript
check: tests
medals: true
minutes: 13

### concept
**Binary search.** Sorted data lets every look throw away half of what is left. 20,000 lines take 15 looks at most, a million take 20.

The bugs live at the edges: `low <= high` (not `<`), and always move past `mid`, or you loop forever.

### interview
The word "sorted" in a question is a hint. Also for "smallest value that works": you can search answers, not only lists.

### task
Someone drags the seek bar through a three-hour film. For every pixel, Campfire has to find the subtitle for that second, and the player stutters.

Write `lineAt(lines, time)`. `lines` are `{ start, end, text }`, sorted by start, never overlapping. Return the text shown at `time`, or `null` in a silence. At `end` the line is already gone.

### hints
1. The lines are sorted, and your code doesn’t use that yet. How do you find a name in a phone book?
2. Look at the middle line. Too late in the film? Forget everything after it. Too early? Forget everything before.
3. Keep `low` and `high`. While `low <= high`: take `mid`, return if `time` is inside, else move `high = mid - 1` or `low = mid + 1`.

### why
The idea behind it: **binary search**.
