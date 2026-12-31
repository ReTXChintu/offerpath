---
id: project
title: "Project: an arena allocator"
order: 12
minutes: 35
interviewWeight: 2
topics: [c, arena allocator, memory management, alignment, allocator]
---

## concept
`malloc` and `free` are general: any size, any order. That generality costs time per call, and it puts the bookkeeping on you: one `free` for every `malloc`, on every path.

Many programs don't need it. A compiler parses a file, builds thousands of small nodes, and throws them all away at the end. A web server handles one request and then needs none of its temporary objects. For that pattern there is a simpler allocator: the **arena** (also called a region or bump allocator).

- Take **one big block** up front.
- To allocate, hand out the next free bytes and **bump** a counter. That is a few instructions, with no search and no per-block header.
- There is **no free for a single object**. At the end, reset the counter or free the whole block: everything goes at once.

Leaks become impossible inside the arena, the objects sit next to each other in memory (good for the cache), and the teardown is one call. The price: you can't give back one object early, and the arena has a fixed size (real ones chain more blocks).

You build one in three steps. Each step's starter is the solution of the step before, plus the new part.

## step bump
title: "Step 1: bump allocation"
kind: code
lang: c
check: lib
minutes: 10

### concept
The whole state of an arena is three fields:

```c
typedef struct {
  unsigned char *base;   // the one block from malloc
  size_t cap;            // its size in bytes
  size_t used;           // how many bytes are handed out
} Arena;
```

`arena_alloc(a, size)` returns `a->base + a->used` and adds `size` to `used`, unless the bytes don't fit.

That "unless" is where real allocators have had security bugs. The obvious test

```c
if (a->used + size > a->cap) return NULL;
```

is wrong for a huge `size`: `used + size` **wraps around** (unsigned arithmetic wraps by definition), becomes a small number, and passes. The caller then gets a pointer and writes far outside the block. Rearrange the test so nothing can wrap: `used` is never more than `cap`, so `cap - used` is safe, and

```c
if (size > a->cap - a->used) return NULL;
```

says the same thing without an addition.

### interview
An arena takes one block and allocates by bumping an offset, so allocation is a few instructions and everything is released together by resetting or freeing the block. It fits per-request or per-phase lifetimes: there's no per-object free, so no leaks or double frees inside it. I write the capacity check as size greater than capacity minus used, because used plus size can wrap around for a huge size.

### task
Finish the arena:

- `arena_init(Arena *a, size_t cap)`: allocate the block; `false` when memory can't be had.
- `arena_alloc(Arena *a, size_t size)`: the next `size` bytes, or `NULL` when they don't fit. Nothing changes when it returns `NULL`.
- `arena_reset(Arena *a)`: forget everything handed out; the block stays.
- `arena_destroy(Arena *a)`: free the block and zero the struct.

The starter's capacity check can be fooled by a huge size, and `arena_reset` is empty.

### hints
1. Try the starter's test by hand with 16 bytes used and a size close to the largest size_t. What does the sum come to?
2. Compare the size with the room that is left: the capacity minus the bytes in use. That subtraction can't wrap.
3. Resetting an arena is one assignment: nothing is in use any more.

## step alignment
title: "Step 2: aligned allocations"
kind: code
lang: c
check: lib
minutes: 12

### concept
The arena hands out raw bytes, and the caller stores ints, doubles and structs in them. Those have **alignment** requirements (lesson 4): a `double` must sit at an address that is a multiple of 8. After a 3-byte allocation, the next free byte is not.

`malloc` solves this by always returning memory aligned for any type. An arena does it per allocation: before handing out bytes, **round the offset up** to the next multiple of the alignment. The skipped bytes are padding, lost until the reset.

For a power of two, rounding up is two operations:

```c
#define ALIGN_UP(n, align) (((n) + (align) - 1) & ~((align) - 1))

ALIGN_UP(13, 8)   // (13 + 7) & ~7  =  20 & ...11111000  =  16
ALIGN_UP(16, 8)   // 16: already aligned
```

Adding `align - 1` pushes any value that is not already a multiple past the next multiple; the mask clears the low bits and lands on it. It works because a power of two minus one is a row of ones (`8 - 1` is `0111`).

What must be aligned is the **address** `base + used`. The block from `malloc` is aligned for every standard type, so aligning the offset is enough for alignments up to that.

Typed allocation is then a one-line macro, which is how arenas are used in practice:

```c
#define ARENA_NEW(a, T) ((T *)arena_alloc_aligned((a), sizeof(T), _Alignof(T)))
Node *n = ARENA_NEW(&arena, Node);
```

### interview
An allocator has to return addresses aligned for the type stored there. In an arena I round the current offset up to the alignment before each allocation, with offset plus align minus one, masked with the complement of align minus one, which works for powers of two. The capacity check comes after the rounding, since the padding uses space too.

### task
Add alignment to the arena from step 1:

- `arena_alloc_aligned(Arena *a, size_t size, size_t align)`: `size` bytes whose address is a multiple of `align` (a power of two, at most 16). `NULL` when they don't fit after the padding; nothing changes then.
- `arena_alloc(Arena *a, size_t size)` now returns memory aligned for any type: alignment 16.

The starter ignores `align`.

### hints
1. Before the capacity check, compute where this allocation would start: the bytes in use, rounded up to a multiple of align.
2. Check the room from that rounded-up offset, not from the old one: the padding takes space as well.
3. Only when it fits, return the base plus the rounded offset, and set the bytes in use to the rounded offset plus the size.

## step strings
title: "Step 3: use it: many strings, one free"
kind: code
lang: c
check: lib
minutes: 13

### concept
Now the payoff. Splitting a line of text into words normally means one `malloc` per word plus one for the array of pointers, and a matching loop of `free`s that every caller must get right.

With an arena, all of it comes from the arena, and the caller's cleanup is a single `arena_destroy` (or `arena_reset`, to run the next line through the same memory):

```c
Arena arena;
arena_init(&arena, 4096);

size_t count;
char **words = split_words(&arena, "ship it on friday", &count);
/* use words[0] ... words[count - 1] */

arena_destroy(&arena);      // the array and every word are gone: one call
```

Notice what the API says about ownership: `split_words` takes the arena as a parameter. The function does not own the result and neither does the caller; the **arena** does. Anyone reading the signature knows how long the result lives. That is the design lesson: tie the lifetime of many small objects to one owner.

Strings need alignment 1. The array of `char *` needs the alignment of a pointer.

### interview
With an arena, a function that builds many small objects takes the arena as a parameter and allocates everything from it; the caller frees or resets the arena once. It removes the per-object free loop and whole classes of leaks, and the signature documents the lifetime. The trade-off is that nothing is released until the arena is, so I size it for the phase or request it serves.

### task
Add two functions on top of the arena from step 2:

- `arena_strdup(Arena *a, const char *s)`: a copy of `s` in the arena, or `NULL` when it doesn't fit.
- `split_words(Arena *a, const char *text, size_t *count)`: split `text` at spaces (one or more). Returns an array of pointers to the words, in order, and stores how many there are in `*count`. The array and the words all live **in the arena**. Returns `NULL` (and a count of 0) when there are no words or the arena is full.

The starter's `split_words` works, but takes every word and the array from `malloc`.

### hints
1. Every malloc in split_words has an arena call that does the same job. Strings can use alignment 1; the array of pointers needs the alignment of a pointer.
2. arena_strdup is the length plus one bytes from the arena, then a copy of the text with its terminator.
3. Count the words first, allocate the array from the arena for that many pointers, then walk the text again and copy each word into the arena.
