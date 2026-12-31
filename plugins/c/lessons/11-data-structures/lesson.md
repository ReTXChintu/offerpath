---
id: data-structures
title: Data structures by hand
order: 11
minutes: 34
interviewWeight: 3
topics: [c, data structures, dynamic array, linked list, hash table, void pointer]
---

## concept
JavaScript gives you `Array`, `Map` and `Set`. C gives you arrays of a fixed size and `malloc`. Everything else you build, and interviewers ask you to build it, because it shows whether you can keep pointers, sizes and ownership straight at the same time.

For each structure know three things: its **layout in memory**, the **cost of each operation**, and **who frees what**.

| Structure | Index | Add at end | Add at front | Find by key | Memory |
|---|---|---|---|---|---|
| Dynamic array | O(1) | O(1) amortised | O(n) | O(n) | one block, cache friendly |
| Linked list | O(n) | O(1) with a tail pointer | O(1) | O(n) | one block per element |
| Hash table | – | – | – | O(1) on average | buckets plus entries |

## step dynamic-array
title: A generic dynamic array
kind: code
lang: c
check: lib
minutes: 10

### concept
C has no generics, so a container that works for **any element type** stores raw bytes and is told the element size:

```c
typedef struct {
  void *data;        // len * elem_size bytes in use, cap * elem_size allocated
  size_t len;
  size_t cap;
  size_t elem_size;
} Vec;

Vec v;
vec_init(&v, sizeof(double));
double x = 2.5;
vec_push(&v, &x);                  // copies sizeof(double) bytes from &x
double *first = vec_at(&v, 0);
```

Two things follow:

- Elements go in and out with **`memcpy`** of `elem_size` bytes. The vector can't assign them, because it doesn't know their type.
- You can't do arithmetic on a `void *` in standard C (what would `+ 1` mean?). To reach element `i`, cast to `char *`, which counts in bytes, and move `i * elem_size` bytes: `(char *)v->data + i * v->elem_size`.

This is exactly how `qsort` handles any array, and why its interface takes the element size.

Growth is by doubling, as in the realloc lesson. A pointer returned by `vec_at` is only valid **until the next push**: a push may move the block.

### interview
A generic container in C stores bytes: it keeps a void-star block, the element size, length and capacity, and copies elements in and out with memcpy. Element i is at the base cast to char-star plus i times the element size. It grows by doubling for amortised constant-time appends, and pointers into it are invalidated by any push that reallocates.

### task
Finish the generic vector:

- `vec_push(Vec *v, const void *elem)`: copy one element to the end, growing by doubling (start with 4). `false` when memory can't be had.
- `vec_at(const Vec *v, size_t i)`: a pointer to element `i`, or `NULL` when `i` is out of range.
- `vec_pop(Vec *v, void *out)`: copy the last element to `out` and remove it. `false` when the vector is empty.

`vec_init`, `vec_free` and the growing are done. The starter computes element addresses in bytes, not in elements.

### hints
1. The starter adds the element's index to the base address as if every element were one byte wide.
2. Element i starts i times the element size bytes after the start of the block.
3. The same address calculation is needed in three places: where push writes, where at reads, and where pop reads.

## step linked-list
title: "A linked list: push, reverse, free"
kind: code
lang: c
check: lib
minutes: 12

### concept
A singly linked list is a chain of nodes, each on the heap, each holding a value and a pointer to the next node. The list is just a pointer to the first node (the **head**); an empty list is `NULL`.

```c
typedef struct Node {
  int value;
  struct Node *next;       // the struct can point to its own type
} Node;
```

Walking it:

```c
for (const Node *n = head; n != NULL; n = n->next) { ... }
```

**Reversing in place** is the single most asked list question. Walk the list once with three pointers and turn each `next` around:

```
prev = NULL, cur = head
repeat while cur is not NULL:
    next = cur->next        save the rest of the list first
    cur->next = prev        turn this node's arrow around
    prev = cur              step forward
    cur = next
the new head is prev
```

The order matters: once `cur->next` is overwritten, the rest of the list is unreachable unless you saved it. That is the bug in most first attempts.

**Freeing** has the same shape and the same trap: read `n->next` **before** `free(n)`, because after `free` the node's memory is not yours to read.

### interview
To reverse a singly linked list in place I keep three pointers: previous, current and next. For each node I save next, point the node back at previous, then advance. It's O(n) time and O(1) space, and the new head is the last previous. To free a list I save the next pointer before freeing each node, because reading a node after freeing it is a use after free.

### task
Fix two functions of the list:

- `list_reverse(Node *head)`: reverse the list in place and return the new head. It must not allocate.
- `list_free(Node *head)`: free every node.

`list_push_front` and `list_length` are right. The starter's `list_reverse` loses most of the list, and its `list_free` reads a node after freeing it.

### hints
1. In the starter's reverse, which value does the walking pointer get after the node's next was pointed backwards?
2. Save the node's next in a local variable before you overwrite it, and step to that saved pointer.
3. list_free needs the same move: read the next pointer first, then free the node, then step.

## step hash-table
title: A hash table with chaining
kind: code
lang: c
check: lib
minutes: 12

### concept
A hash table finds a value by key in O(1) on average. The idea:

1. A **hash function** turns the key into a number.
2. That number, modulo the number of **buckets**, picks a bucket.
3. Two keys can land in the same bucket (a **collision**). With **chaining**, each bucket is a linked list of the entries that landed there.

```c
typedef struct Entry {
  char *key;               // the table's own copy of the key
  int value;
  struct Entry *next;      // the next entry in the same bucket
} Entry;

typedef struct {
  Entry **buckets;         // an array of bucket_count list heads
  size_t bucket_count;
  size_t len;
} Map;
```

Three details decide whether it is correct:

- **Compare keys with `strcmp`, not `==`.** `==` on two `char *` compares addresses: two equal strings in different buffers are "different".
- **The table must own its keys.** If it stores the caller's pointer, the key changes or disappears whenever the caller reuses its buffer. Copy the key on insert, and free the copy on remove and on destroy.
- **Putting an existing key updates it**; it must not add a second entry.

Performance depends on the **load factor** (entries divided by buckets). When it passes about 0.75, real tables grow the bucket array and re-insert everything ("rehash"). With a bad hash function or too few buckets, every lookup degrades to walking one long list: O(n).

### interview
A hash table hashes the key to pick a bucket; with chaining each bucket is a linked list of entries. Lookup is O(1) on average and O(n) in the worst case, when many keys collide. I compare string keys with strcmp, the table copies and owns its keys, and inserting an existing key updates in place. To keep chains short it resizes and rehashes when the load factor passes about three quarters.

### task
Fix the string-to-int map. The hash function, `map_new` and `map_len` are done.

- `map_put(Map *m, const char *key, int value)`: insert, or update the value when the key is already there. The map keeps **its own copy** of the key. `false` when memory can't be had.
- `map_get(const Map *m, const char *key, int *out)`: `true` and the value in `*out` when the key is there.
- `map_remove(Map *m, const char *key)`: remove the entry; `true` when it was there.
- `map_free(Map *m)`: free everything the map owns.

The starter compares keys by address and stores the caller's pointer. When you make the map copy its keys, the checked heap will tell you where they must be freed.

### hints
1. The helper that finds an entry compares two pointers. Two strings with the same text in different buffers have different addresses: compare the text.
2. On insert, allocate a copy of the key (its length plus one) and store the copy in the entry.
3. Whoever allocates frees: the copied key must be freed where an entry is removed, and for every entry when the map is destroyed.
