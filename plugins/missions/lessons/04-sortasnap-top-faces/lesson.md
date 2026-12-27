---
id: sortasnap-top-faces
title: Who is in the most photos?
order: 4
group: Sort-A-Snap
minutes: 12
interviewWeight: 2
topics: [problem solving, hash maps, counting]
---

## step mission
title: Who is in the most photos?
kind: code
lang: javascript
check: tests
medals: true
minutes: 12

### concept
**Counting with a map.** Count first, rank later. One pass fills a `Map` from thing to count, then you sort only the **different** things, which are usually far fewer than the items.

Two rules in one sort: `b.count - a.count || a.name.localeCompare(b.name)`. The second part only speaks when the first is zero.

### interview
"Top K frequent elements" is this. If they push for more, mention a heap: no need to sort everything for the top three.

### task
The wedding album is in. The bride’s mother wants a wall of fame: the people who got themselves into the most photos.

Write `wallOfFame(photos, count)`. Each photo is a list of names. Return the `count` names seen in the most photos, most first. On a tie, alphabetical order.

### hints
1. Before you can rank people you need a number for each of them.
2. One walk through all photos, and a `Map` from name to count. Careful: the same name twice in one photo.
3. `for (const name of new Set(photo)) counts.set(name, (counts.get(name) ?? 0) + 1)`, then sort the entries by count, then by name.

### why
The idea behind it: **counting with a map**.
