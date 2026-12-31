---
id: lifetimes
title: Stack, heap and lifetimes
order: 10
minutes: 16
interviewWeight: 3
topics: [c, stack, heap, lifetime, dangling pointer, storage duration]
---

## concept
Every object in a C program has a **lifetime**: the time during which its memory is yours. Using a pointer after the lifetime of what it points to has ended is undefined behaviour. The pointer is then called **dangling**.

There are three kinds of storage:

| Storage | Created | Destroyed | Example |
|---|---|---|---|
| **Automatic** (the stack) | when the function or block is entered | when it is left | local variables, parameters |
| **Static** | before `main` starts | when the program ends | globals, `static` locals, string literals |
| **Allocated** (the heap) | by `malloc` | by `free` | anything whose lifetime you decide |

The **stack** is fast (allocating is just moving a pointer) and small (typically 1 to 8 MB per thread), and it is reused constantly: the memory of a function that returned is given to the next function that is called. The **heap** is slower and as big as memory allows, and nothing is freed until you say so.

## step predict-dangling
title: "Predict: returning the address of a local"
kind: predict
answer: 2
minutes: 3

### concept
```c
#include <stdio.h>

int *make(void) {
  int n = 42;
  return &n;
}

int main(void) {
  int *p = make();
  printf("hello\n");
  printf("%d\n", *p);
  return 0;
}
```

### task
What is true about the second `printf`?

### choices
1. It always prints 42: the value was stored before the function returned.
2. It always prints 0: locals are cleared when a function returns.
3. Undefined behaviour: it may print 42, another number, or crash.
4. The program does not compile.

### why
`n` is an automatic variable: its lifetime ends when `make` returns, so `p` dangles. The memory is not cleared, so the old 42 may still be there, which is why this bug survives testing. But the first `printf` has since used the same stack memory for its own locals, so the 42 is probably overwritten. It compiles, with a warning ("address of stack memory associated with local variable returned"). Never ignore that warning.

## step return-buffer
title: Return memory that outlives the function
kind: code
lang: c
check: lib
minutes: 6

### concept
A function that builds a string has three honest ways to hand it back:

1. **Allocate it on the heap** and return the pointer. The caller owns it and must `free` it. Say so in the comment.
2. **Write into a buffer the caller provides** (next step). No allocation, and the caller decides the lifetime.
3. Return a pointer to **static** storage. Simple, but every call overwrites the last result, and it is not safe with threads.

What it can't do is return the address of its own local array: that array's lifetime ends at the `return`.

For option 1 you need the size before you allocate. `snprintf(NULL, 0, ...)` formats nowhere and returns the length the text needs:

```c
int n = snprintf(NULL, 0, "%s-%d", name, id);   // how long would it be?
char *out = malloc((size_t)n + 1);
if (!out) return NULL;
snprintf(out, (size_t)n + 1, "%s-%d", name, id);
```

### interview
A local variable lives on the stack until its function returns, so returning its address gives a dangling pointer; it often seems to work because the stack isn't cleared, until another call reuses the memory. To return a string I either allocate it and document that the caller frees it, or I take the buffer and its size from the caller. I use snprintf with a NULL buffer to measure before allocating.

### task
Fix `make_label(const char *name, int n)`. It returns a new string `name-n` (for example `job-7`) **on the heap**, exactly as big as the text needs. The caller frees it. Return `NULL` when memory can't be had.

The starter returns its local array. Look at the compiler warning in the output.

### hints
1. The array buf stops existing when the function returns. The returned pointer points into stack memory that the next call reuses.
2. Ask snprintf for the needed length first, by giving it NULL and 0 as the buffer and its size.
3. Allocate that length plus one, format into the new block, and return the block.

## step caller-buffer
title: Let the caller own the buffer
kind: code
lang: c
check: lib
minutes: 7

### concept
A function that returns a pointer to its own **static** buffer looks convenient:

```c
const char *ordinal(int n) {
  static char text[16];            // one buffer, shared by every call
  snprintf(text, sizeof text, "%dth", n);
  return text;
}

printf("%s and %s\n", ordinal(1), ordinal(2));   // prints the same text twice
```

Both calls return the same address, and the second call overwrote the first result before `printf` read either. Old library functions have this flaw (`strtok`, `asctime`, `inet_ntoa`); their fixed versions (`strtok_r`, `asctime_r`, `inet_ntop`) all use the same cure: **the caller passes the buffer and its size.**

```c
char *ordinal(int n, char *buf, size_t cap);

char a[8], b[8];
printf("%s and %s\n", ordinal(1, a, sizeof a), ordinal(2, b, sizeof b));
```

Now the caller decides where the text lives (the stack, a struct, the heap), nothing is shared, and there is no allocation to forget to free. The function must respect `cap` and say when the text did not fit.

### interview
Returning a pointer to a static buffer means every call shares one result: two calls in one expression alias each other, and it isn't reentrant or thread-safe. That's why strtok and asctime got _r versions. I prefer the caller-provides-the-buffer design: the function takes the buffer and its capacity, never allocates, and reports when the result doesn't fit.

### task
Rewrite `ordinal(int n, char *buf, size_t cap)` for `n >= 0`. It writes `1st`, `2nd`, `3rd`, `4th`, `11th`, `12th`, `13th`, `21st`, `112th`, ... into `buf` and returns `buf`. When the text (with its terminator) does not fit in `cap` bytes, it returns `NULL`.

The suffix rule is in the starter and is right. The starter ignores `buf` and `cap` and uses a static buffer.

### hints
1. The starter writes every result into the same static array, so two results can't exist at the same time.
2. Format into the caller's buffer with its capacity, and keep the number snprintf returns.
3. Return the caller's buffer when that number is smaller than cap, and NULL otherwise.
