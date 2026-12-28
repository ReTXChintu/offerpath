---
id: trees
title: Trees
order: 7
minutes: 22
interviewWeight: 3
topics: [binary tree, bst, bfs, dfs, level order, lowest common ancestor]
---

## concept
A **binary tree** node here is `{ val, left, right }`, with `null` for a missing child. Two ways to visit every node, both `O(n)`:

- **DFS** (depth first): go deep first, with recursion or a stack. Pre-order, in-order, post-order.
- **BFS** (breadth first): level by level, with a queue.

A **BST** (binary search tree) adds a rule: everything in the left subtree is smaller than the node, everything in the right subtree is bigger. So a search goes left or right at each node: `O(h)`, where `h` is the height (`log n` when balanced, `n` when it's a long chain).

## step traversal-order
title: In-order on a BST
kind: predict
minutes: 2
answer: 3

### concept
The three DFS orders differ only in **when** you look at the node:

- **pre-order**: node, left, right (copy a tree, print a folder tree);
- **in-order**: left, node, right;
- **post-order**: left, right, node (delete a tree, sizes of folders).

### interview
In-order traversal of a BST visits the values in sorted order, which is why it's used to validate a BST or find the k-th smallest element. Pre-order is used to copy or serialize a tree, post-order when the children must be done before the parent.

### task
This BST has root `4`, children `2` and `6`, and leaves `1`, `3`, `5`, `7`. What does this print?

```js
function walk(node) {
  if (!node) return;
  walk(node.left);
  console.log(node.val);
  walk(node.right);
}
walk(root);
```

### choices
1. `4 2 6 1 3 5 7`
2. `4 2 1 3 6 5 7`
3. `1 3 2 5 7 6 4`
4. `1 2 3 4 5 6 7`

### why
It is **in-order** (left, node, right). On a BST that visits the values in **sorted order**: `1 2 3 4 5 6 7`. Choice 1 is level order (BFS), choice 2 pre-order, choice 3 post-order.

## step level-order
title: Level order (BFS)
kind: code
lang: javascript
check: tests
medals: true
minutes: 6

### concept
**Pattern: BFS level by level.** Keep the nodes of the current level in an array. Read their values, then build the **next** level from their children, left to right. Repeat until a level is empty.

A queue with `shift` also works, but `shift` is `O(n)` (the stacks and queues lesson), so a big tree becomes `O(n²)`. Building one array per level (or a queue with a head index) keeps it `O(n)`.

- Brute force: a queue with `shift`. **O(n²)** on a big tree.
- Optimal: level arrays or an index-based queue. **O(n)** time, O(width) space.

Use BFS for "level order", "right side view", "minimum depth", "zigzag".

### interview
For level order I do BFS and process one level at a time: I record the values of the current level and collect their children, left then right, as the next level. Every node is visited once, so it's O(n) time and O(width) extra space. In JavaScript I avoid shift on a big queue because it's O(n).

### task
Write `levelOrder(root)`: the values level by level, each level left to right, as an array of arrays. An empty tree gives `[]`.

### hints
1. If you have all the nodes of one level in order, how do you get all the nodes of the next level in order?
2. Start with a level holding only the root. In a loop: push the values of the level to the answer, then make the next level from each node's left and right child (when not null). Stop when the level is empty.

## step validate-bst
title: Validate a BST
kind: code
lang: javascript
check: tests
medals: true
minutes: 7

### concept
The trap: checking only `left.val < node.val < right.val` is **not enough**. In `[5, 4, 6, null, null, 3, 7]`, node `3` is a correct left child of `6`, but it is in the right subtree of `5`, so it must be bigger than 5.

**Pattern: DFS with a valid range.** Each node must be inside a range `(low, high)` set by its ancestors. Going left, the node's value becomes the new `high`; going right, it becomes the new `low`. Start with `(-Infinity, Infinity)`.

- Brute force: for each node, scan its whole left and right subtrees. **O(n · h)**.
- Optimal: one DFS with ranges. **O(n)** time, **O(h)** stack.

An in-order walk that checks the values are strictly increasing also works.

### interview
Comparing a node only with its children misses violations deeper down, so I pass down a valid range. Going left, the current value becomes the upper bound; going right, it becomes the lower bound, and every node must be strictly inside its range. It's O(n) time and O(h) stack. Alternatively, an in-order traversal must be strictly increasing.

### task
Write `isValidBST(root)`: `true` if every node's left subtree has only smaller values and its right subtree only bigger values (no duplicates). An empty tree is valid.

### hints
1. A node deep in the tree must respect every ancestor above it, not only its parent. What does that give, for each node, as an allowed range of values?
2. Use a recursive helper that takes a node, a low bound and a high bound. A node outside its bounds is invalid; its left child gets the node's value as the new high bound, its right child as the new low bound. Default parameters can carry the starting bounds.

## step lca-bst
title: Lowest common ancestor in a BST
kind: code
lang: javascript
check: tests
medals: true
minutes: 5

### concept
The **lowest common ancestor** (LCA) of `p` and `q` is the deepest node that has both of them below it (a node counts as its own ancestor).

**Pattern: use the BST order.** Start at the root:

- `p` and `q` both smaller: the LCA is on the left.
- both bigger: it's on the right.
- otherwise they **split** here (or one of them is this node): this node is the LCA.

- Brute force (any binary tree): find the path to `p` and to `q`, and compare them. **O(n)** per question.
- Optimal in a BST: walk down once. **O(h)** per question, O(1) space with a loop.

For a general binary tree (no order), the classic answer is a DFS that returns the node when `p` is found in one subtree and `q` in the other: `O(n)`.

### interview
In a BST I don't need to search both subtrees: if both values are smaller than the current node I go left, if both are bigger I go right, and the first node where they split, or that equals one of them, is the LCA. That's O(h), log n for a balanced tree. For a plain binary tree I'd use the recursive O(n) version.

### task
Write `lcaBst(root, p, q)`. `p` and `q` are values that exist in the BST. Return the **value** of their lowest common ancestor.

### hints
1. Look at the root. If both values are smaller than it, can the answer be on the right side, or the root itself?
2. Walk down from the root in a loop: go left when both values are smaller, right when both are bigger, and stop at the first node where that's not true.
