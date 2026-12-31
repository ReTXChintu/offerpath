---
id: strings
title: Strings and buffer overflows
order: 3
minutes: 20
interviewWeight: 3
topics: [c, strings, buffer overflow, strlen, strcpy, snprintf, null terminator]
---

## concept
C has no string type. A string is an **array of `char` that ends with a zero byte**, written `'\0'` (the "null terminator"). Nothing stores the length: every function finds the end by walking until it meets that zero.

```c
char word[] = "hi";      // 3 bytes: 'h', 'i', '\0'
```

That one design decision explains most security bugs in C programs: a missing terminator, or a buffer one byte too small, and a function keeps reading or writing past the end.

## step predict-sizeof
title: "Predict: sizeof and strlen"
kind: predict
answer: 2
minutes: 3

### concept
```c
#include <stdio.h>
#include <string.h>

int main(void) {
  char a[] = "hello";
  const char *p = "hello";
  printf("%zu %zu %zu\n", sizeof(a), strlen(a), sizeof(p));
  return 0;
}
```

`sizeof` is the size of the **variable** in bytes, known at compile time. `strlen` **counts** characters at run time until it meets `'\0'`. In this sandbox a pointer is 4 bytes (8 on a 64-bit computer).

### task
What does it print here?

### choices
1. 5 5 5
2. 6 6 6
3. 6 5 4
4. 5 5 4

### why
`a` is an array initialised from the literal: 5 letters plus the terminator, so `sizeof(a)` is 6. `strlen(a)` stops at the terminator and does not count it: 5. `p` is a pointer, so `sizeof(p)` is the size of a pointer: 4 here, 8 on a 64-bit computer. It says nothing about the string. Also: `a` is your own copy that you may change; `p` points at a string literal, which you must not modify.

## step length-and-copy
title: strlen and a copy on the heap
kind: code
lang: c
check: lib
minutes: 6

### concept
The length of a string is the number of chars **before** the terminator. The memory it needs is **one more**:

```c
const char *name = "Asha";      // strlen(name) is 4, the string occupies 5 bytes
char *copy = malloc(strlen(name) + 1);
```

Forgetting the `+ 1` is the most common C bug there is. The copy then writes its terminator one byte past the block: a **buffer overflow**. In a real program that byte belongs to something else (the allocator's bookkeeping, or another variable), and the crash comes later, somewhere unrelated.

In this plugin the heap is checked: an overflow is reported at the copy, with both sizes. Normal C gives you no such help unless you build with AddressSanitizer (`-fsanitize=address`).

`strlen` is O(n): it walks the string every time. Don't call it in a loop condition.

### interview
A C string is a char array ending in a zero byte. Its length doesn't include the terminator, so a copy needs strlen plus one bytes. Getting that wrong is an off-by-one buffer overflow, which corrupts whatever sits after the buffer. I size buffers from the length plus one, and in tests I build with AddressSanitizer so the overflow is reported where it happens.

### task
Write both without the string functions of `<string.h>`:

- `size_t str_len(const char *s)`: the number of chars before the terminator.
- `char *str_copy(const char *s)`: a new string on the heap with the same text (what `strdup` does). The caller frees it. Return `NULL` when `malloc` fails.

The starter's copy is one byte short.

### hints
1. Walk a counter forward while the char at that position is not the zero byte.
2. How many bytes does the starter ask malloc for, and how many does its loop write, the terminator included?
3. Allocate the length plus one, so the terminator fits inside the block.

## step bounded-copy
title: A copy that can't overflow
kind: code
lang: c
check: lib
minutes: 7

### concept
`strcpy(dst, src)` copies until it meets the terminator of `src`. It does not know how big `dst` is. If `src` is longer, it writes past the end: the classic **stack buffer overflow** that attackers used for decades to take over programs.

```c
char name[8];
strcpy(name, user_input);      // any input of 8 or more chars writes outside name
```

The "safe" `strncpy(dst, src, n)` has its own trap: when `src` has `n` or more chars, it copies `n` chars and **does not add a terminator**. The next `strlen` or `printf` runs off the end.

So a good bounded copy does three things:

1. writes at most `cap` bytes, terminator included;
2. **always** terminates (when `cap` is at least 1);
3. tells the caller whether the text was cut.

BSD's `strlcpy` does exactly this: it returns the length of the source, so `result >= cap` means "truncated". It is not in standard C, so you often write it yourself, or use `snprintf` (next step).

### interview
strcpy doesn't know the destination's size, so a longer source overflows it. strncpy is bounded but leaves the result unterminated when the source fills the buffer. I use a copy that takes the capacity, always terminates and returns the source length so the caller can detect truncation, like strlcpy, or I use snprintf.

### task
Write `size_t copy_text(char *dst, size_t cap, const char *src)`:

- copy at most `cap - 1` chars of `src` into `dst`, then always add the terminator;
- when `cap` is 0, write nothing;
- return the length of `src` (so the caller knows the text was cut when the result is `>= cap`).

The starter uses `strncpy` and returns the wrong number.

### hints
1. With a source longer than the buffer, strncpy fills every byte with text and leaves no room for the terminator.
2. Copy the smaller of two numbers of chars: the source length, and the capacity minus one. Then write the zero byte right after them.
3. The return value is the full length of the source, also when only a part was copied. A capacity of 0 must write nothing at all.

## step snprintf
title: Build text with snprintf
kind: code
lang: c
check: lib
minutes: 5

### concept
`sprintf(buf, "%s is %d", name, age)` formats into `buf` with no idea how big `buf` is. Like `strcpy`, it overflows on long input. Use **`snprintf`**, which takes the capacity:

```c
char buf[32];
int n = snprintf(buf, sizeof buf, "%s (%d)", name, age);
```

`snprintf` writes at most `sizeof buf` bytes and always terminates. Its return value is the number of chars the **full** text needs, not counting the terminator. So:

- `n < 0`: a formatting error;
- `n >= (int)sizeof buf`: the text was cut (truncated);
- otherwise everything fit, and `n` is its length.

That return value also lets you ask "how big must my buffer be?": `snprintf(NULL, 0, ...)` writes nothing and returns the needed length.

Format specifiers must match their arguments: `%d` for `int`, `%u` for `unsigned`, `%zu` for `size_t`, `%ld` for `long`, `%s` for a string, `%p` for a pointer. A mismatch is undefined behaviour; compilers warn about it (`-Wformat`).

Never pass user input as the format itself: `printf(user_text)` lets a `%s` or `%n` in the input read or write memory. Write `printf("%s", user_text)`.

### interview
I use snprintf instead of sprintf: it takes the buffer size, always terminates, and returns the length the full output needs, so a result greater than or equal to the size means the text was truncated. I never pass user input as the format string, because that is a format string vulnerability.

### task
Write `bool describe(char *out, size_t cap, const char *name, int age)`.

It writes `name (age)`, for example `Asha (31)`, into `out`, which has room for `cap` bytes. It returns `true` when the whole text fit, and `false` when it was cut (the buffer then holds as much as fits, terminated).

The starter uses `sprintf`.

### hints
1. sprintf never looks at cap. Which function takes the capacity as its second argument?
2. Keep the number that the formatting function returns: it is the length the full text needs.
3. The text fit when that number is not negative and is smaller than cap.
