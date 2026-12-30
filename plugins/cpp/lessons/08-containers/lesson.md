---
id: containers
title: "STL containers, iterators and invalidation"
order: 8
minutes: 24
interviewWeight: 3
topics: [c++, stl, vector, map, unordered_map, iterators, iterator invalidation, complexity]
---

## concept
The standard library's containers cover what you use `Array`, `Map` and `Set` for in JavaScript, with one difference that matters in interviews: each has a documented **memory layout**, a **cost for every operation**, and rules for **when pointers and iterators into it stop being valid**.

An **iterator** is a generalised pointer into a container: `begin()` points at the first element, `end()` one **past** the last (the half-open range from C). `*it` reads, `++it` advances.

## step choosing
title: Which container, and what it costs
kind: read
minutes: 6

### concept
| Container | Layout | Index | Insert / erase | Find | Notes |
|---|---|---|---|---|---|
| `std::vector<T>` | one contiguous block | O(1) | end: O(1) amortised; middle: O(n) | O(n), or O(log n) when sorted | **the default**: cache friendly |
| `std::deque<T>` | blocks of elements | O(1) | both ends: O(1) | O(n) | a queue that needs both ends |
| `std::list<T>` | a node per element, linked both ways | O(n) | O(1) at a known position | O(n) | iterators stay valid; `splice` moves nodes |
| `std::map<K, V>` | a balanced tree (red-black) | – | O(log n) | O(log n) | **sorted** by key |
| `std::unordered_map<K, V>` | a hash table | – | O(1) average | O(1) average, O(n) worst | no order; needs a hash |
| `std::set<T>`, `std::unordered_set<T>` | as the maps, keys only | – | as the maps | as the maps | uniqueness, membership |

Rules of thumb:

- Reach for **`vector`** first. Contiguous memory beats clever structures for most sizes, even with O(n) inserts.
- Need lookup by key? **`unordered_map`**, unless you need the keys **in order** or range queries (`lower_bound`): then **`map`**.
- `list` is rarely right. Its one real strength is that inserting and erasing never invalidate other iterators (the LRU cache project uses that).

**Iterator invalidation** (the rules people get wrong):

| Container | What invalidates iterators, pointers and references |
|---|---|
| `vector` | any insert that makes it **grow** (reallocate): everything. Otherwise an insert or erase: everything at and after that position |
| `deque` | any insert or erase in the middle: everything. At the ends: iterators yes, references no |
| `list`, `map`, `set` | only an erase, and only for the erased element |
| `unordered_map` | a **rehash** (on growth): all iterators; references to elements stay valid |

Using an invalidated iterator is undefined behaviour. In this lab the library's iterators are checked and freed memory is poisoned, so it usually fails loudly; in a normal build it reads freed memory silently.

### interview
My default is vector: contiguous, cache friendly, O(1) index and amortised O(1) append. For key lookup I use unordered_map, O(1) on average, or map when I need ordered keys or range queries, at O(log n). I know the invalidation rules: a vector insert that reallocates invalidates every iterator, pointer and reference; node-based containers like list and map only invalidate the erased element.

## step erase
title: Erase while iterating
kind: code
lang: cpp
check: lib
minutes: 6

### concept
Erasing from a vector moves every later element one place forward, and **invalidates the iterator you erased through**. The loop that looks right is wrong twice:

```cpp
for (auto it = v.begin(); it != v.end(); ++it) {
  if (*it < 0) v.erase(it);       // it is invalid now; and ++it would skip the next element anyway
}
```

`erase` **returns the iterator to the element after the erased one**. Use it, and only advance when you did not erase:

```cpp
for (auto it = v.begin(); it != v.end();) {
  if (*it < 0) it = v.erase(it);
  else ++it;
}
```

That is correct but O(n²) when many elements go, since each erase shifts the tail. The idiomatic way does one pass. `std::remove_if` moves the elements to **keep** to the front and returns where the leftovers begin; it can't shrink the container (an algorithm only has iterators), so you erase the tail yourself. This is the **erase-remove idiom**:

```cpp
v.erase(std::remove_if(v.begin(), v.end(), [](int x) { return x < 0; }), v.end());
```

C++20 wraps it up: `std::erase_if(v, predicate)` and `std::erase(v, value)`.

Calling `std::remove` and forgetting the `erase` is a classic bug: the container keeps its size, with leftover values at the end.

### interview
Erasing invalidates the iterator, so in a loop I assign the iterator erase returns and only increment when I didn't erase. For removing many elements I use the erase-remove idiom, or std::erase_if in C++20, which is a single O(n) pass. std::remove on its own doesn't shrink the container; it only returns the new logical end.

### task
Fix both functions:

- `drop_negatives(v)` removes every negative number from the vector, keeping the order of the rest.
- `remove_word(words, word)` removes every occurrence of `word`.

The starter's first function skips elements after an erase; the second calls `std::remove` and never erases.

### hints
1. After an erase, the iterator in the starter's loop is invalid, and the loop's increment would step over the element that slid into the erased place.
2. Either assign the iterator that erase returns and only increment in the other case, or use the one-pass form: remove_if, then erase the tail.
3. std::remove returns the start of the leftovers. They are still in the vector until you erase from there to the end.

## step invalidation
title: "A push_back that invalidates"
kind: code
lang: cpp
check: lib
minutes: 6

### concept
A vector keeps its elements in one block with some spare capacity. When a `push_back` finds the block full, the vector allocates a **bigger block, moves the elements over and frees the old one**. Every iterator, pointer and reference into the old block now dangles.

```cpp
std::vector<int> v{1, 2, 3};
int& first = v[0];
v.push_back(4);          // may reallocate
first = 10;              // writes into freed memory if it did
```

The dangerous form is a loop that grows the vector it is iterating over:

```cpp
for (auto it = v.begin(); it != v.end(); ++it) {
  if (*it % 2 == 0) v.push_back(*it);     // it may dangle after this line
}
```

Even without a reallocation that loop is wrong: `end()` moves with every push, so the loop also visits the elements it just added.

Safe patterns:

- loop by **index** up to the size the vector had **before** the loop (an index survives reallocation; a pointer does not);
- `reserve()` enough capacity first (no reallocation until the capacity is exceeded);
- collect the new elements in a second vector and append them afterwards.

### interview
A vector reallocates when it outgrows its capacity, which invalidates all iterators, pointers and references into it. So I don't hold a reference to an element across a push_back, and I never grow a vector inside an iterator loop over it. I loop by index up to the original size, or reserve first, or build the additions separately and append them at the end.

### task
Fix `append_evens(v)`: it appends a copy of every even number of the original vector to its end, in order. `{1, 2, 4}` becomes `{1, 2, 4, 2, 4}`.

The starter pushes into the vector while iterating over it.

### hints
1. The starter's iterator points into a block that the vector may free during the loop, and the loop's end keeps moving as elements are added.
2. Remember how many elements the vector has before the loop starts.
3. Loop over the indexes from zero up to that original count. An index is still good after the vector has moved its elements.

## step map-lookup
title: "Look up without inserting"
kind: code
lang: cpp
check: lib
minutes: 6

### concept
`map[key]` is convenient and has a surprise: when the key is **not** there, `operator[]` **inserts it** with a default value (0 for an int) and returns a reference to that. So a "read" changes the map:

```cpp
std::map<std::string, int> stock;
if (stock["apples"] > 0) { ... }     // "apples" is now in the map, with 0
```

Because it may insert, `operator[]` is **not const**: you can't call it on a `const std::map&`. That is a hint from the type system that it is the wrong tool for a lookup.

To look up without inserting:

```cpp
if (stock.contains("apples")) { ... }             // C++20: is the key there?

auto it = stock.find("apples");                   // one lookup, then use the result
if (it != stock.end()) use(it->second);

int n = stock.at("apples");                       // throws std::out_of_range when missing
```

`find` returns an iterator to the entry (a `pair` of key and value: `it->first`, `it->second`), or `end()`. Calling `contains` and then `[]` looks the key up twice; `find` does it once.

`operator[]` is still right for **writes** and counters: `counts[word]++` inserts 0 and increments.

### interview
operator[] on a map inserts a default-constructed value when the key is missing, so it isn't a lookup and isn't const. For reads I use find, which does one lookup and tells me whether the key exists, or contains in C++20, or at when a missing key is an error. I keep operator[] for insert-or-update, like counting.

### task
`Inventory` counts items in stock. Its read functions use `operator[]`, so asking about an item that was never added adds it, and none of them can be called on a `const Inventory`.

Fix `has` and `count` so they don't change the inventory and are `const`:

- `has(item)`: `true` when the item is in stock with a count above 0;
- `count(item)`: its count, or 0 when it was never added.

### hints
1. Asking for a missing key with the square brackets inserts it. Use the map's find function, which returns end when the key is missing.
2. When find gives an entry, its count is the second part of the pair the iterator points to.
3. Neither function changes the object any more, so both can be marked const.
