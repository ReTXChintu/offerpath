---
id: graphs
title: Graphs
order: 8
minutes: 24
interviewWeight: 3
topics: [graphs, bfs, dfs, grid, flood fill, topological sort, shortest path]
---

## step graph-cheat-sheet
title: "Cheat sheet: BFS, DFS and topological sort"
kind: read
minutes: 4

### concept
A **graph** is nodes plus edges. Interviews hide graphs in many shapes: a grid (each cell is a node, its 4 neighbours are edges), courses and prerequisites, friends, flights, words that differ by one letter.

**Store it** as an adjacency list: an array (or `Map`) from a node to the list of its neighbours. Build it in one pass over the edges.

**Always keep a `visited` set** (or a boolean array). Without it, a cycle makes you loop forever. Mark a node as visited **when you add it** to the queue or stack, not when you take it out, or the same node gets added many times.

| You need | Use | Why |
|---|---|---|
| shortest path, fewest steps (all edges cost 1) | **BFS** with a queue | it visits nodes in order of distance, so the first time you reach the target is the shortest |
| "is it connected?", count groups, flood fill, all paths | **DFS** with a stack or recursion | simple, goes deep first |
| an order that respects "A before B", or "is there a cycle?" in a directed graph | **topological sort** (Kahn's algorithm) | repeatedly take a node with nothing left before it |
| shortest path with different edge weights | Dijkstra (a heap) | BFS is not enough when edges cost different amounts |

**BFS in words:** put the start in a queue with distance 0. Take the front, look at its neighbours, and for each one not visited: mark it, give it distance + 1, add it to the back. Use an index into an array instead of `shift`.

**DFS in words:** push the start on a stack. Pop a node, and push each neighbour not visited yet (marking it). Recursion is the same idea with the call stack, but a long path (a big grid) can overflow it, so an explicit stack is safer in JavaScript.

All of these are **O(V + E)**: each node and each edge is handled once. On a grid that is `O(rows × cols)`.

### interview
I first say what the nodes and edges are, then pick the traversal: BFS for the fewest steps since it explores by distance, DFS for connectivity and flood fill, and topological sort for dependencies. I always keep a visited set, marking nodes when I add them. Each of these is O(V + E).

## step grid-path
title: Shortest path in a grid (BFS)
kind: code
lang: javascript
check: tests
medals: true
minutes: 7

### concept
**Pattern: BFS on a grid.** Each open cell is a node; its up, down, left and right open neighbours are edges. BFS visits cells in order of distance from the start, so the first time it reaches the target, that distance is the shortest.

Keep a `dist` grid (`-1` for "not reached"): it is your visited set and your answer at once.

- Brute force: start with "infinity" everywhere and keep improving every cell from its neighbours until nothing changes. Each round is `O(cells)`, and a winding maze needs about as many rounds as the path is long: **O(cells²)**.
- Optimal: BFS. **O(rows × cols)**.

### interview
The grid is a graph with edges between neighbouring open cells, all with the same cost, so BFS gives the shortest path: it visits cells in order of distance. I keep a distance grid that doubles as the visited set, mark cells when I enqueue them, and use an index instead of shift. It's O(rows times cols).

### task
`grid` is an array of equal-length strings: `'.'` is open, `'#'` is a wall. Write `shortestPath(grid)`: the fewest moves (up, down, left, right) from the top-left cell to the bottom-right cell, or `-1` if you can't get there (or either of them is a wall).

### hints
1. Which traversal reaches cells in order of their distance from the start? What does that tell you the first time you reach the target?
2. Keep a queue of cells (an array plus a read index) and a distance grid filled with minus one. For each cell you take out, try the four neighbours: inside the grid, not a wall and not reached yet get distance plus one and go to the back of the queue.

## step islands
title: Count the islands (DFS flood fill)
kind: code
lang: javascript
check: tests
medals: true
minutes: 6

### concept
**Pattern: flood fill.** Scan the grid. Each time you find land that you have not seen yet, that is a **new island**: count it, then visit (flood) all land connected to it, so you never count it again.

The flood can be DFS (a stack) or BFS (a queue). Use an explicit stack: recursion over a big island can overflow the call stack.

- Brute force: for every land cell, explore its whole island again to see if it is the island's first cell. **O(cells × island size)**.
- Optimal: flood each island once, with a shared `seen` grid. **O(rows × cols)**.

### interview
I scan every cell; when I find unvisited land I count a new island and flood fill it with DFS, marking every connected land cell as visited. Each cell is visited once, so it's O(rows times cols). I use an explicit stack rather than recursion so a big island can't overflow the call stack.

### task
`grid` is an array of equal-length strings: `'1'` is land, `'0'` is water. Write `countIslands(grid)`: the number of islands. Land cells connect up, down, left and right (not diagonally).

### hints
1. When you find a land cell, how can you make sure that no other cell of the same island is counted later?
2. Keep a seen grid of booleans. On unseen land: add one to the count, then use a stack to visit every connected land cell, marking each as seen when you push it.

## step course-order
title: Course schedule (topological sort)
kind: code
lang: javascript
check: tests
medals: true
minutes: 8

### concept
**Pattern: topological sort (Kahn's algorithm).** For each course, count how many prerequisites it still **waits** for (its in-degree). Every course waiting for nothing can be taken now: put it in the order. Taking a course **unlocks** the courses that need it: lower their count, and when one reaches 0, it can be taken too.

If some courses are never reached, they wait on each other: there is a **cycle**, and no valid order exists.

- Brute force: again and again, scan all courses for one whose prerequisites are all taken. **O(V · (V + E))**.
- Optimal: Kahn's algorithm with in-degrees and a queue. **O(V + E)**.

Used for build systems, package installs (npm), task scheduling, spreadsheet formulas.

### interview
It's a directed graph, and I need a topological order. With Kahn's algorithm I count each course's unmet prerequisites, start from the courses with none, and each time I take a course I decrement the courses it unlocks, adding them when they reach zero. If I can't take all n courses, there's a cycle. It's O(V + E).

### task
There are `n` courses, `0` to `n - 1`. Each `[course, before]` in `prereqs` means `before` must be taken before `course`. Write `courseOrder(n, prereqs)`: any order of all courses that respects every prerequisite, or `[]` if it's impossible.

### hints
1. Which courses can you take right now, at the very start? What changes for the other courses once you take one?
2. Build a list of the courses each course unlocks, and count how many prerequisites each course waits for. Start with the courses that wait for nothing; when you take a course, lower the counts it unlocks and add those that reach zero. If fewer than n courses got in, return an empty array.
