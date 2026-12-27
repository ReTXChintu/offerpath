# Daily missions: interview questions

Short model answers, one per mission idea. Say them in your own words.

### 1. When do you reach for hash maps and sets, and why?
A `Set` or `Map` answers "is it in here?" in about the same time whether it holds ten things or a million. Comparing every email with every SMS is 30,000 × 30,000 = 900 million checks. Noting the SMS down first is 30,000 + 30,000. That trade, a little memory for a lot of time, is the most useful one in interviews. Listen for "have we seen this before", "find the pair" or "count how many". They nearly always want a hash map.

### 2. When do you reach for closures, and why?
A function remembers the **variables** around it, not the values they had when it was made. `var` gives the whole function one shared variable, so all buttons look at the same one, after the loop has finished with it. `let` and `const` make a fresh variable per round, so each button keeps its own. A classic JavaScript question, usually with `setTimeout` in a loop. Say "all callbacks share one binding" and you have answered it.

### 3. When do you reach for merging intervals, and why?
Sort by start time and everything that can overlap ends up next to each other. Then one walk with one number, "busy until", is enough. The trap is a short plan inside a long one: take the **maximum** end, not the latest one you saw. Meeting rooms, calendar bookings, "merge intervals": sort by start, keep the running end.

### 4. When do you reach for counting with a map, and why?
Count first, rank later. One pass fills a `Map` from thing to count, then you sort only the **different** things, which are usually far fewer than the items. Two rules in one sort: `b.count - a.count || a.name.localeCompare(b.name)`. The second part only speaks when the first is zero. "Top K frequent elements" is this. If they push for more, mention a heap: no need to sort everything for the top three.

### 5. When do you reach for sliding window, and why?
When neighbouring answers share most of their work, don’t redo it. Slide: add what comes in, subtract what goes out. That turns more than a billion additions into 80,000. And start your "best so far" from a real answer: starting at 0 breaks as soon as everything is negative. Listen for "in a row", "substring", "subarray", "within the last N". That is a window.

### 6. When do you reach for promises and retries, and why?
Split it: one function that is stubborn about **one** piece, and one line that runs it for all. `return await` inside `try` matters. With a plain `return`, the promise leaves before it fails and your `catch` never sees it. `Promise.all` starts nothing itself: `map` starts all of them, `all` waits and keeps the order. Follow-ups to expect: wait longer between tries (backoff), and never more than N at a time.

### 7. When do you reach for binary search, and why?
Sorted data lets every look throw away half of what is left. 20,000 lines take 15 looks at most, a million take 20. The bugs live at the edges: `low <= high` (not `<`), and always move past `mid`, or you loop forever. The word "sorted" in a question is a hint. Also for "smallest value that works": you can search answers, not only lists.

### 8. When do you reach for stacks, and why?
Last in, first out: that is a stack, and an array with `push` and `pop` is one. Undo is two of them facing each other. Every step moves the current value onto one pile and takes the new one off the other. A new change throws the future away, because it no longer follows from the present. Matching brackets, "next greater element", browser back and forward: all stacks.

### 9. When do you reach for breadth-first search, and why?
Spread out one step at a time: first everything one bus away, then two. The first time you reach the goal, that is the fewest. Two things make it work: a **visited** set, or circles never end, and a map of neighbours, so each bus line is read once. "Fewest steps", "shortest path" with equal steps, "how many levels": breadth-first. If the steps have different costs, say Dijkstra.

### 10. When do you reach for greedy with balances, and why?
Reduce the story to one number per person first. Two hundred expenses become five balances, and the rest is easy. Then be greedy: every transfer finishes at least one person. The last one settles two at once, so you never need more than people minus one. Greedy is right when one step never spoils the next. Say **why** it doesn’t: here, each transfer takes one person out for good.
