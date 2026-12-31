---
id: memory
title: "malloc, realloc and free"
order: 5
minutes: 26
interviewWeight: 3
topics: [c, malloc, free, realloc, memory leak, double free, use after free, heap]
---

## concept
In JavaScript you create objects and the garbage collector frees them. C has no garbage collector. Memory that must outlive the function that creates it comes from the **heap**, and you manage it by hand:

```c
int *a = malloc(10 * sizeof *a);   // ask for 10 ints; the bytes are NOT zeroed
if (!a) return false;              // malloc returns NULL when it can't
a[0] = 1;
free(a);                           // give it back, exactly once
```

Four mistakes cause most real bugs:

| Mistake | What it is |
|---|---|
| **Leak** | You lose the last pointer to a block without freeing it. The memory is gone until the program exits |
| **Use after free** | You read or write a block after `free` |
| **Double free** | You free the same block twice |
| **Buffer overflow** | You write past the end of a block |

In a normal C program, the last three are undefined behaviour: often nothing visible happens, and the crash comes later and somewhere else. This plugin runs your code on a **checked heap** that reports each one, with the line that allocated the block. Outside this lab you get the same help from AddressSanitizer (`-fsanitize=address`) and Valgrind.

Two details of the checked heap are worth knowing, because debug heaps on Windows do the same: fresh memory is filled with the byte `0xCD` and freed memory with `0xDD`. An int that prints as `-842150451` (0xCDCDCDCD) was never set; `-572662307` (0xDDDDDDDD) was read after free.

## step malloc-size
title: Ask for the right number of bytes
kind: code
lang: c
check: lib
minutes: 5

### concept
`malloc` takes a number of **bytes**. For an array you multiply the count by the size of one element:

```c
int *a = malloc(n * sizeof *a);      // sizeof *a is the size of what a points to
```

Writing `sizeof *a` instead of `sizeof(int)` keeps the line right when the type of `a` changes later.

Know the family:

- `malloc(bytes)`: uninitialised memory;
- `calloc(count, size)`: zeroed memory, and it checks that `count * size` does not overflow;
- `realloc(p, bytes)`: resize a block (next steps);
- `free(p)`: give it back; `free(NULL)` does nothing.

All of them can fail: check for `NULL`. And `malloc(n * sizeof *a)` with a huge `n` can overflow the multiplication and allocate far too little; use `calloc` or check `n` first.

### interview
malloc takes bytes, so for an array I multiply the count by sizeof of the element, written as sizeof star-pointer so it follows the type. The memory is uninitialised; calloc zeroes it and checks the multiplication for overflow. I check the result for NULL and free every block exactly once.

### task
Fix `make_range(int n)`: it returns a new array with the ints `0, 1, ..., n - 1`. The caller frees it. For `n <= 0` it returns `NULL`.

The starter passes the count where malloc wants bytes. Run it: the checked heap tells you how far the writes went.

### hints
1. The starter asks for n bytes, but writes n ints of 4 bytes each.
2. Multiply the count by the size of one element.

## step leak
title: Find the leak
kind: code
lang: c
check: lib
minutes: 5

### concept
A **leak** is a block you can no longer free, because no pointer to it is left. It happens most often in three places:

```c
char *tmp = malloc(64);
/* ... */
return result;               // 1. a temporary that is never freed

if (!second) return NULL;    // 2. an early return that skips the cleanup of `first`

p = malloc(32);
p = malloc(64);              // 3. overwriting the only pointer to the first block
```

One leak of 64 bytes is nothing. The same leak in a server's request handler is an outage: memory grows with every request until the process is killed.

The rule that keeps you safe is **ownership**: for every block, decide which function (or struct) is responsible for freeing it, and write it down in the function's comment: "the caller frees the result".

How a leak is found: at the end of each check, this plugin's heap looks for blocks that nothing points to any more, the same way LeakSanitizer and Valgrind decide. A block that a global still points to is not a leak; it is just not freed yet.

### interview
A leak is heap memory that is no longer reachable and was never freed. The usual causes are a temporary buffer, an early return that skips cleanup, and overwriting the only pointer. I give every allocation one clear owner, keep cleanup on a single exit path, and run tests under LeakSanitizer or Valgrind. In a long-running service a small leak per request becomes steadily growing memory.

### task
`shout(const char *s)` returns a new string: `s` in upper case with `!` at the end (`"hi"` becomes `"HI!"`). The caller frees the result.

It works, and it leaks. Find the block that is never freed and free it at the right moment.

### hints
1. The function allocates two blocks and returns one. Who frees the other?
2. The upper-case temporary is no longer needed once its text has been copied into the result. Free it before returning.

## step realloc
title: Grow a block with realloc
kind: code
lang: c
check: lib
minutes: 8

### concept
`realloc(p, bytes)` resizes a block. It may grow it in place, or **move** it: allocate a new block, copy the old bytes, free the old block, and return the new address. After a successful `realloc`, the old pointer is dead.

```c
int *bigger = realloc(list->data, new_cap * sizeof *bigger);
if (!bigger) return false;      // the old block is still valid and still owned by list
list->data = bigger;
```

The trap is the one-liner:

```c
list->data = realloc(list->data, bytes);   // on failure: data becomes NULL, and the old block leaks
```

When `realloc` fails it returns `NULL` and **leaves the old block alone**. Assigning the result straight back throws away your only pointer to it.

Two more facts for interviews:

- Any other pointer into the old block (an element you held, an iterator) is invalid after a `realloc` that moved it. In this lab `realloc` always moves, so such a bug shows every time, not once a month.
- Grow by **doubling** the capacity, not by adding 1. Doubling copies each element a constant number of times on average ("amortised O(1)" per push); adding 1 copies everything on every push, which is O(n²) in total.

### interview
realloc may move the block, so afterwards only the returned pointer is valid, and every pointer into the old block is stale. On failure it returns NULL and keeps the old block, so I assign to a temporary first; assigning straight back to the same pointer would leak the block and lose the data. I grow capacity geometrically so that appends are amortised constant time.

### task
`IntList` is a growable array of ints. Fix `list_reserve` and finish the idea:

- `list_reserve(IntList *l, size_t cap)`: make room for at least `cap` ints. Return `false` when memory can't be had, and in that case **leave the list exactly as it was**.
- `list_push(IntList *l, int v)`: append `v`, doubling the capacity when the list is full (start with 4). Return `false` when it can't grow.

The starter's `list_reserve` assigns `realloc`'s result straight back.

### hints
1. What does the starter store in the list when realloc returns NULL? And what happened to the block that held the numbers?
2. Keep realloc's result in a local pointer. Only when it is not NULL, store it in the list and update the capacity.
3. list_push already doubles through list_reserve. It only has to stop when list_reserve says false.

## step free-order
title: Free in the right order
kind: code
lang: c
check: lib
minutes: 6

### concept
A struct that owns heap memory needs a matching pair: one function that builds it and one that tears it down.

```c
Student *student_new(const char *name, ...);   // allocates the struct AND what it points to
void student_free(Student *s);                 // frees what it points to, THEN the struct
```

The order in the destroy function matters: the pointers to the inner blocks live **inside** the struct. Free the struct first and you must read freed memory to find them: a **use after free**.

```c
free(s);
free(s->name);     // reads s after it was freed: undefined behaviour
```

Other rules worth saying out loud:

- `free(NULL)` is defined to do nothing, so a destroy function should accept `NULL` too. It makes cleanup paths simpler.
- After `free(p)`, `p` still holds the old address (a **dangling pointer**). Freeing it again is a **double free**, which corrupts the allocator. Setting `p = NULL` after freeing turns a second `free` into a harmless no-op.
- A **deep copy** duplicates the inner blocks; a shallow copy (plain struct assignment) leaves two structs owning the same block, and whoever frees second double-frees.

### interview
A destroy function frees the members first and the struct last, because the member pointers live in the struct. It should accept NULL like free does. After freeing I don't touch the pointer again; where a pointer outlives the block I set it to NULL so a repeated free is harmless. When a struct owns memory, copying it has to be a deep copy, or two owners will free the same block.

### task
A `Student` owns two heap blocks: its name and its array of scores.

- `student_new` makes **deep copies** of the name and the scores it is given.
- `student_free` frees everything, in a safe order, and does nothing for `NULL`.

The starter's `student_new` is right. Its `student_free` is wrong in two ways.

### hints
1. Look at the order of the three free calls. Where do the name and scores pointers live?
2. Free the two inner blocks first, then the struct itself.
3. Before any of that, return early when the student pointer is NULL.
