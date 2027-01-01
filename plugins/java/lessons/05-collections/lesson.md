---
id: collections
title: "Collections: choosing one and not breaking it"
order: 5
minutes: 18
interviewWeight: 3
topics: [java, collections, arraylist, linkedlist, hashmap, treemap, linkedhashmap, hashset, iterator, fail-fast, concurrentmodificationexception, lru cache]
---

## step choose
title: Choose the right collection
kind: code
lang: java
check: lib
minutes: 6

### concept
| You need | Use | Cost |
|---|---|---|
| a list by position (a JS array) | `ArrayList` | `get` O(1), add at the end O(1), insert or remove in the middle O(n) |
| a stack or a queue | `ArrayDeque` | both ends O(1) |
| lookup by key, any order | `HashMap` | O(1) on average |
| lookup by key, **insertion order** (as a JS `Map`) | `LinkedHashMap` | O(1), a little more memory |
| keys **sorted** | `TreeMap` | O(log n) |
| unique values | `HashSet`, `LinkedHashSet`, `TreeSet` | as the map with that name |

`LinkedList` is almost never the answer: to insert in the middle you first walk there, and its nodes are spread over memory.

**How a `HashMap` works** (a favourite question): an array of buckets, 16 at first. The key's `hashCode` picks the bucket; `equals` finds the entry in it. Entries in one bucket form a linked list, and since Java 8 a list longer than 8 becomes a balanced tree, so a bad hash gives O(log n) instead of O(n). When the map is 75% full (the **load factor**) the array doubles and the entries are spread again. A `HashMap` promises **no order**.

`merge` counts in one line: `counts.merge(word, 1, Integer::sum)`. `computeIfAbsent(key, k -> new ArrayList<>()).add(x)` groups.

`List.of` and `Map.of` make unmodifiable collections without nulls; `Arrays.asList` has a fixed size.

### interview
My defaults are ArrayList and HashMap. I take a LinkedHashMap when insertion order matters, a TreeMap when I need sorted keys or ranges, and an ArrayDeque for a stack or a queue. A HashMap picks a bucket by hash code, searches it with equals, turns long buckets into trees, and doubles at 75 percent load; if I know the size I give it at the start to avoid resizing.

### task
Complete the class `Skills`. The order of each result matters:

1. `unique(words)`: each word once, in the order of its **first** appearance.
2. `count(words)`: how often each word occurs, with the words **sorted from A to Z**.
3. `lastThree(words)`: the last three words added, the **newest first** (fewer when there are fewer).

### hints
1. The starter's sets and maps lose the order. The table has one for "insertion order" and one for "sorted".
2. For the counts, choose the map by the order you need, then use merge on it.
3. The third one needs no special collection: walk the list from its end and stop after three.

## step remove-while-iterating
title: Remove while you iterate
kind: code
lang: java
check: lib
minutes: 5

### concept
```java
for (Job j : jobs) {
    if (j.closed()) jobs.remove(j);      // ConcurrentModificationException
}
```

Only one thread is at work here, and still the name says "concurrent". A `for`-each uses an **iterator**. The list counts its structural changes; the iterator remembers the count and checks it at every `next()`. If someone else changed the list, it stops at once: it is **fail-fast**. The check is a help to find bugs, not a guarantee: when you remove the second to last element, the loop ends quietly and skips one.

Ways to do it right:

- `list.removeIf(j -> j.closed())`: short, and O(n);
- an explicit `Iterator` and its own `remove()`;
- build a new list and leave the old one alone.

The collections of `java.util.concurrent` don't throw: their iterators work on a snapshot (`CopyOnWriteArrayList`) or see changes or not (`ConcurrentHashMap`, "weakly consistent").

### interview
Changing a list while a for-each loop walks it throws a ConcurrentModificationException, because the iterator is fail-fast: it compares a modification counter. I use removeIf, or the iterator's own remove, or build a new list. Fail-fast is best effort, so I never rely on the exception. Iterators of concurrent collections don't throw; they are weakly consistent or use a snapshot.

### task
Repair the class `Cleanup`. Both methods change the collection they get and return **how many** entries they removed:

1. `dropClosed(jobs)` removes all closed jobs from the list.
2. `dropEmpty(byCompany)` removes the companies whose list of jobs is empty.

### hints
1. Collections have a method that removes everything a condition is true for. It returns whether it removed something, not how many.
2. The number removed is the difference between two sizes.
3. A map has no such method itself, but its views do: values() and entrySet() are windows on the map, so removing there removes from the map.

## step lru-cache
title: An LRU cache
kind: code
lang: java
check: lib
minutes: 7

### concept
An **LRU cache** has a maximum size; when it is full, the entry that was **used least recently** goes. It is one of the most asked coding tasks, and `get` and `put` must be O(1).

By hand you combine a hash map (find the entry) with a doubly linked list (keep the order of use). Java has both in one class: a `LinkedHashMap` keeps a linked list through its entries. Its third constructor argument, `accessOrder`, switches from insertion order to **order of access**: each `get` and `put` moves the entry to the end.

```java
new LinkedHashMap<K, V>(16, 0.75f, true) {
    @Override
    protected boolean removeEldestEntry(Map.Entry<K, V> eldest) {
        return size() > 100;          // asked after each put
    }
};
```

The braces after the constructor call make an **anonymous subclass**: a class without a name, for one place.

The structure is not thread-safe, and with access order even a `get` changes it. For real use, companies take the Caffeine library, or Redis when several servers share the cache.

### interview
An LRU cache needs constant-time get and put, so I use a hash map plus a doubly linked list. In Java a LinkedHashMap in access order with removeEldestEntry overridden does exactly that. It isn't thread-safe, even for reads, so I would put a lock around it, or use Caffeine in production.

### task
Write the class `LruCache<K, V>` with a capacity given to the constructor:

- `get(key)`: the value, or `null`. The entry counts as used.
- `put(key, value)`: stores or replaces, and counts as used. If there are more entries than the capacity afterwards, the least recently used one goes.
- `size()`

Use the `LinkedHashMap` way, or write the linked list yourself; the checks accept both.

### hints
1. Keep the map in a private final field and pass the three methods on to it, instead of extending the map: then callers can't reach the methods that would break the rule.
2. Two things must be set: the access order in the constructor, and the rule for when the eldest entry goes.
3. In the rule, compare the map's size with the capacity. It is asked after the new entry is in.
