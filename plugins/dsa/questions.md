# DSA interview questions

Short model answers. Say them in your own words. Each one is something you practised in the lessons.

### 1. How do you approach a coding problem you have never seen?
I restate it and ask about the input size, duplicates, negative numbers and empty input. I give the brute force and its Big-O first, then find the bottleneck, usually a repeated search or repeated work, and pick a pattern that removes it: a hash map, two pointers, a window, binary search, a heap or DP. I say the new time and space complexity before coding, and test with a small example and the edge cases after.

### 2. What does Big-O mean, and what about space complexity?
Big-O describes how the work grows with the input size in the worst case, ignoring constants: one loop is O(n), a loop inside a loop O(n²), halving each step O(log n). Space complexity counts the extra memory, like a hash map with one entry per item, which is O(n). Hidden loops count too: includes, indexOf, shift and splice are O(n) in JavaScript.

### 3. Why is a hash map so useful, and what does it cost?
A Map or Set answers "have I seen this?" in O(1) on average, so a nested search loop becomes one pass, for example two sum goes from O(n²) to O(n). The cost is O(n) extra memory, and the worst case is O(n) per lookup with many collisions, which modern engines make very unlikely.

### 4. When do you use two pointers?
When the array is sorted, or can be sorted, and each comparison tells me which side to move: pair sum, three sum, container with most water, removing duplicates in place, palindromes. Each step discards one element for good, so it's O(n) with O(1) extra space.

### 5. When is a sliding window the right pattern, and why is it O(n)?
For contiguous subarrays or substrings: longest, shortest, best sum, at most k distinct. I grow the right edge and shrink the left edge only when the window breaks the rule. Both edges only move forward, so each element enters and leaves once: O(n), even with a while loop inside the for loop.

### 6. What is a monotonic stack?
A stack whose values stay increasing or decreasing. For "next greater element" or "days until warmer", I keep indexes still waiting for an answer; a new bigger value pops and answers them. Each index is pushed and popped once, so it's O(n) instead of the O(n²) scan.

### 7. How do you implement a queue in JavaScript?
Arrays have no O(1) dequeue: shift moves every element, so it's O(n), and BFS with shift on a large graph becomes quadratic. I use an array with a head index, or two stacks, which gives O(1) amortized enqueue and dequeue.

### 8. What is "binary search on the answer"?
When the answer is a number and a check "does this value work?" is monotonic, meaning if it works then every bigger value works too, I binary search the value itself between its lowest and highest possible values. Ship packages within D days, Koko eating bananas and split array largest sum all work like that: O(n log range).

### 9. What are common binary search bugs?
Off-by-one errors and a range that stops shrinking, which loops forever when lo equals mid with two elements left. I keep one consistent template, like searching for the first index where a condition becomes true with lo and hi as a half-open range, and check the two-element case. In other languages also overflow in lo plus hi, which is why people write lo plus half the difference.

### 10. How do you detect a cycle in a linked list?
Floyd's fast and slow pointers: slow moves one node, fast moves two. If there is a cycle they meet; if not, fast reaches null. It's O(n) time and O(1) space, unlike a Set of visited nodes which is O(n) memory. The same pointers find the middle of a list.

### 11. How do you reverse a linked list, and why not recursion?
I walk once with previous, current and next: save next, point current back to previous, move both forward; previous is the new head. That's O(n) time and O(1) space. A recursive version uses O(n) call stack, which can overflow on a long list.

### 12. BFS or DFS: how do you choose?
BFS explores by distance, so it gives the shortest path when every edge costs the same, and it's natural for level-by-level questions. DFS goes deep first and is simpler for connectivity, flood fill, cycle detection and trying all paths. Both are O(V + E) with a visited set; with weighted edges I need Dijkstra.

### 13. How do you validate a binary search tree?
Checking each node only against its children is not enough, because a node must respect every ancestor. I pass down a valid range: going left, the node's value becomes the upper bound, going right the lower bound. Or I check that an in-order traversal is strictly increasing. Both are O(n).

### 14. How does topological sort work, and what is it for?
For a directed graph of dependencies, Kahn's algorithm counts the unmet prerequisites of each node, starts from nodes with none, and each time it takes a node it decrements its dependents, adding those that reach zero. If not every node gets taken, there's a cycle. It's O(V + E) and is used for course schedules, build systems and package installs.

### 15. What is a heap, and when do you use it?
A complete binary tree stored in an array where each parent is smaller than its children (a min-heap), so the minimum is at index 0. Push and pop are O(log n). I use it for top k (a heap of size k gives O(n log k)), merging k sorted lists, scheduling and running medians. JavaScript has no built-in heap, so I write one or use a library.

### 16. How do you merge overlapping intervals?
Sort by start time so overlapping intervals are adjacent, then walk once: if the next interval starts before the last merged one ends, extend the end with the maximum of both ends, otherwise start a new block. Sorting makes it O(n log n). For meeting rooms I sort starts and ends separately and sweep to find the maximum overlap.

### 17. What is dynamic programming, and how do you find the recurrence?
It's recursion with overlapping subproblems, where I store each answer once. I define the state in one sentence, write how it's built from smaller states, set the base cases, and fill in an order where smaller states come first, top-down with memoization or bottom-up with a table. The complexity is the number of states times the work per state.

### 18. Why does greedy fail for coin change?
Taking the biggest coin first isn't always optimal: with coins 1, 5, 6 and 9 and amount 11, greedy gives 9 plus 1 plus 1, three coins, but 5 plus 6 is two. DP tries every last coin for every amount, which is O(amount times number of coins).

### 19. Memoization or tabulation?
Memoization is the recursive solution plus a cache: easy to derive from the brute force and it only computes the states it needs, but deep recursion can overflow the stack. Tabulation fills a table bottom-up: no recursion limit and often less memory, because I can keep only the last row or the last two values.

### 20. How do you avoid duplicates in backtracking?
I sort the input so equal values sit together, and at the same depth of the search I skip a value equal to the one just tried. For combinations I recurse with a start index so I never go back to earlier items, which removes reordered copies. Sorting also allows pruning: once a candidate is too big, every later one is too.

### 21. How would you design an LRU cache?
I need O(1) lookup and O(1) reordering, so a hash map pointing into a doubly linked list ordered by use: on access I move the node to the front, and to evict I remove the tail. In JavaScript a Map keeps insertion order, so deleting and re-inserting a key on use, and evicting the first key, gives the same O(1) behaviour.

### 22. What is the time complexity of sorting, and of JavaScript's sort?
Comparison sorts can't beat O(n log n) in general. JavaScript's Array.prototype.sort is stable and O(n log n) in modern engines (V8 uses TimSort), but without a compare function it sorts numbers as strings, so I always pass a comparator like a minus b. Counting or bucket sort can be O(n) when the values are in a small range.
