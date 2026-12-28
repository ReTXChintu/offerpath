---
id: linked-lists
title: Linked lists
order: 6
minutes: 17
interviewWeight: 2
topics: [linked list, pointers, fast and slow pointers, cycle detection]
---

## concept
A **linked list** is a chain of nodes. Here a node is a plain object `{ val, next }`, and the last node's `next` is `null`. There is no index: to reach node 1000 you walk 1000 steps. Most list problems are about **rewiring `next` carefully**, without losing the rest of the list.

Draw it. Three boxes and arrows on paper solve most bugs. And prefer **loops** to recursion on lists: a recursive walk over 100,000 nodes can overflow the call stack.

## step reverse-list
title: Reverse a list
kind: code
lang: javascript
check: tests
medals: true
minutes: 5

### concept
**Pattern: three pointers (`prev`, `node`, `next`).** Walk the list once. For each node, point its `next` **back** to the previous node. But first save the old `next`, or you lose the rest of the list.

- Brute force: put the nodes in an array with `unshift` (each `unshift` is `O(n)`), then relink. **O(n²)**.
- Optimal: one pass, rewiring in place. **O(n)** time, **O(1)** space.

### interview
I walk the list once with three references: the previous node, the current node and the next one. I save next, point the current node back to previous, and move both forward. At the end previous is the new head. It's O(n) time and O(1) space; a recursive version is shorter but uses O(n) stack.

### task
Write `reverseList(head)`. Reverse the list **in place** (change the `next` links, don't make new nodes) and return the new head. An empty list is `null`.

### hints
1. When you point a node's next back to the node before it, how do you still reach the rest of the list?
2. Keep a previous reference, starting at null. In a loop: save the next node, point the current node to previous, then move previous and current one step forward. Return previous.

## step has-cycle
title: Does the list loop?
kind: code
lang: javascript
check: tests
medals: true
minutes: 5

### concept
**Pattern: fast and slow pointers (Floyd).** Move `slow` one step and `fast` two steps at a time.

- No loop: `fast` reaches the end (`null`).
- A loop: both end up inside it, and `fast` gains one step per round on `slow`, so it **catches** it.

- Brute force: keep a list of seen nodes and search it each time. **O(n²)**.
- With a `Set` of seen nodes: **O(n)** time but **O(n)** space.
- Optimal: fast and slow. **O(n)** time, **O(1)** space.

The same two pointers find the **middle** of a list (when `fast` reaches the end, `slow` is in the middle).

### interview
I use Floyd's fast and slow pointers: slow moves one step, fast moves two. If there's a cycle, fast gains one node per step inside it and must meet slow; if not, fast reaches null. That's O(n) time and O(1) space, better than a Set of visited nodes which needs O(n) memory.

### task
Write `hasCycle(head)`: `true` if following `next` from `head` ever comes back to a node already visited, `false` if it reaches `null`. Compare **nodes**, not values.

### hints
1. Imagine two runners on a track, one twice as fast. On a straight road what happens, and what happens on a circular track?
2. Move one reference by one node and another by two nodes each round. If they ever point to the same node, there is a loop; if the faster one runs out of nodes, there isn't.

## step merge-two
title: Merge two sorted lists
kind: code
lang: javascript
check: tests
medals: true
minutes: 6

### concept
**Pattern: dummy head + tail pointer.** Start the result with a fake node (`dummy`), so you never have to ask "is this the first node?". Keep `tail`, the last node of the result. Each round, attach the smaller of the two front nodes to `tail` and move forward. When one list runs out, attach the rest of the other one.

- Brute force: insert each node of `b` into `a` by walking from the start every time. **O(n · m)**.
- Optimal: one merge pass. **O(n + m)** time, **O(1)** extra space (the nodes are reused).

This is the merge step of merge sort, and the base of "merge k sorted lists" in the heaps lesson.

### interview
I use a dummy head and a tail pointer. While both lists have nodes, I attach the smaller front node to the tail and advance that list; then I attach whatever is left. It reuses the existing nodes, so it's O(n + m) time and O(1) extra space, and the dummy node removes the special case for the first node.

### task
`a` and `b` are sorted lists (either can be `null`). Write `mergeTwo(a, b)`: one sorted list made of **the same nodes** (no copies). Return its head.

### hints
1. Which node comes first in the result? And after you take it, what is the next question you ask?
2. Make a dummy node and a tail reference pointing to it. While both lists have nodes, link the smaller front node after tail and move forward. Then link the rest of the non-empty list. The answer starts after the dummy.
