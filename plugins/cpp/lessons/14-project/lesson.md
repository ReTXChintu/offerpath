---
id: project
title: "Project: an LRU cache"
order: 14
minutes: 40
interviewWeight: 3
topics: [c++, lru cache, std::list, std::unordered_map, templates, move semantics, data structures]
---

## concept
A cache keeps the results of slow work (a database query, a parsed file) so the next request is fast. Memory is limited, so when the cache is full something must go. **LRU** ("least recently used") throws out the entry that has gone unused the longest, on the bet that what was used recently will be used again.

"Design an LRU cache" is one of the most asked interview questions, because the good answer combines two containers:

- `get(key)` and `put(key, value)` must both be **O(1)**;
- a hash map alone finds entries in O(1) but has no order;
- a list alone keeps the order but needs O(n) to find an entry;
- **together**: a doubly linked list holds the entries in order of use, and a hash map points from each key to its node in the list.

You build it in three steps, as a class template `LruCache<K, V>`. Each step's starter is the solution of the step before, plus the new part.

## step recency
title: "Step 1: keep the order of use"
kind: code
lang: cpp
check: lib
minutes: 12

### concept
Keep the entries in a `std::list<std::pair<K, V>>` with the **most recently used at the front** and the least recently used at the back. Three rules make it an LRU cache:

1. `get` of a key that is there moves its entry to the **front**.
2. `put` of a key that is there replaces the value and moves the entry to the front. It must not add a second entry.
3. `put` of a new key into a full cache first removes the entry at the **back**.

Moving a node inside a list is what `std::list` is good at:

```cpp
items_.splice(items_.begin(), items_, it);   // move the node at `it` to the front
```

`splice` relinks the node. It copies nothing, allocates nothing, and **iterators and pointers to the moved element stay valid**. That last property is what step 2 depends on.

`get` returns a **pointer** to the value (`nullptr` when the key is missing): no copy of the value, and it works for values that can't be copied. The pointer is valid until that entry is replaced or evicted.

### interview
An LRU cache keeps entries ordered by last use and evicts from the cold end when it is full. I keep a doubly linked list with the most recent at the front: a hit moves the node to the front with splice, an insert goes to the front, and eviction pops the back. splice relinks the node without copying and keeps iterators valid.

### task
The cache finds entries by walking the list (that is fine for this step). Fix the three rules:

- `get(key)`: a pointer to the value, or `nullptr`. A hit makes the entry the most recently used.
- `put(key, value)`: inserts, or replaces the value of an existing key; either way the entry becomes the most recently used. When a new key arrives in a full cache, the **least** recently used entry is evicted first.

`keys()` returns the keys from the most to the least recently used; the checks use it.

### hints
1. The front of the list is the most recently used entry, the back the least. Which end does the starter remove from when the cache is full?
2. A hit in get must move the found node to the front. The list's splice function moves one node without copying it.
3. In put, look for the key first. When it is there, replace the value and move the node to the front, and return before anything is added or evicted.

## step constant-time
title: "Step 2: O(1) with a hash map of iterators"
kind: code
lang: cpp
check: lib
minutes: 14

### concept
Walking the list makes every `get` O(n). Add an index: a hash map from each key to **the list iterator of its entry**.

```cpp
std::list<std::pair<K, V>> items_;
std::unordered_map<K, typename std::list<std::pair<K, V>>::iterator> index_;
```

(`typename` is needed because `std::list<...>::iterator` depends on the template parameters, and the compiler must be told it is a type.)

Now `get` is: look the key up in the map (O(1) on average), `splice` its node to the front (O(1)), return a pointer to the value. Nothing walks the list.

This design works **because `std::list` never invalidates iterators to other elements**: inserting, erasing elsewhere and `splice` all leave them valid. With a `std::vector`, every insert at the front would move the elements and every stored position would be wrong.

The two structures must always agree, so every change touches both:

| Operation | List | Map |
|---|---|---|
| insert a new key | `emplace_front` | `index_[key] = items_.begin()` |
| hit | `splice` to the front | nothing: the iterator is still valid |
| evict | `pop_back` | `erase` the key of the back entry **first** |

Erase the map entry **before** popping the node: afterwards the key you need is gone.

### interview
For O(1) get and put I pair the list with an unordered_map from key to the list iterator of that entry. A lookup goes through the map, then splice moves the node to the front. It relies on std::list keeping iterators valid across insertions, erasures of other nodes and splice. Every mutation updates both structures; on eviction I erase the map entry using the back node's key before popping the node.

### task
The cache from step 1 is correct but walks the list. Make `get`, `put` and `contains` **O(1) on average**: add the hash map from key to list iterator, and keep it in step with the list.

The checks count how often keys are compared. With a walk through the list, 500 lookups in a cache of 500 entries compare keys about 250,000 times; with the map it is about 500.

### hints
1. Add a member: an unordered_map from the key type to an iterator of the list. The private find function can then ask the map instead of walking.
2. When a new entry is put at the front of the list, store the iterator of that front element in the map under its key.
3. When the back entry is evicted, erase its key from the map first, then remove the node. A hit needs no change to the map: splice keeps the iterator valid.

## step load-and-erase
title: "Step 3: load on a miss, and erase"
kind: code
lang: cpp
check: lib
minutes: 14

### concept
Callers of a cache almost always write the same three lines: look the key up; on a miss, compute the value; store it. Put that in the cache itself, with the "compute" part passed in as a callable (the *cache-aside* pattern in one function):

```cpp
template <typename Loader>
V& get_or_load(const K& key, Loader load) {
  if (V* hit = get(key)) return *hit;
  put(key, load(key));          // load runs only on a miss
  return *get(key);
}

User& user = users.get_or_load(42, [&](int id) { return db.fetch_user(id); });
```

`Loader` is a template parameter, so any callable works (a lambda, a function, a function object) and the call is inlined. No `std::function` is needed.

Because the cache takes `K` and `V` **by value and moves them in**, it also works for values that can't be copied, such as `std::unique_ptr<Session>`. Eviction and `erase` then destroy the value, which runs its destructor and frees what it owns: RAII all the way down, with no cleanup code in the cache.

`erase` must keep the two structures in step, like every other change: remove the node from the list **and** the key from the map. A map entry that outlives its node holds an iterator to freed memory, and the next lookup of that key follows it.

### interview
I'd add a get-or-load that takes a callable for the miss path, so callers can't forget to store what they computed, and the loader only runs on a miss. Taking keys and values by value and moving them in makes the cache work with move-only types like unique_ptr; eviction and erase just destroy the entry, and its destructor releases what it owns. Every operation keeps the list and the index consistent.

### task
Finish the cache:

- `get_or_load(key, load)`: on a hit, a reference to the cached value; on a miss, it calls `load(key)` once, stores the result as the most recently used entry and returns a reference to it.
- `erase(key)`: removes the entry; `true` when it was there. The list and the map must both forget it.

The starter's `get_or_load` never stores what it loads (and returns a reference to a local), and its `erase` forgets the map.

### hints
1. get_or_load: try get first and return the value it points to. Only on a miss call the loader, put the result into the cache, and return the value that is now stored there.
2. Never return a reference to a local variable of get_or_load: return a reference to the value inside the cache.
3. erase: find the key in the map; when it is there, erase the list node the map points to, then erase the key from the map.
