---
id: trippin-fewest-buses
title: Fewest buses to the temple
order: 9
group: Trippin
minutes: 15
interviewWeight: 2
topics: [problem solving, bfs, graphs]
---

## step mission
title: Fewest buses to the temple
kind: code
lang: javascript
check: tests
medals: true
minutes: 15

### concept
**Breadth-first search.** Spread out one step at a time: first everything one bus away, then two. The first time you reach the goal, that is the fewest.

Two things make it work: a **visited** set, or circles never end, and a map of neighbours, so each bus line is read once.

### interview
"Fewest steps", "shortest path" with equal steps, "how many levels": breadth-first. If the steps have different costs, say Dijkstra.

### task
Trippin knows which places have a direct bus between them. Your friends are tired and want the fewest buses, not the shortest road.

Write `fewestBuses(buses, from, to)`. `buses` are pairs like `["Fort", "Market"]` and run both ways. Return how many buses it takes, or `-1` if you can’t get there.

### hints
1. Think in rounds. Where can you be after one bus? And after two?
2. Keep the places of this round and a `Set` of places you have already been, so you never go back.
3. First build a `Map` from place to its neighbours. Without it you read all bus lines again for every place.

### why
The idea behind it: **breadth-first search**.
