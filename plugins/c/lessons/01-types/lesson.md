---
id: types
title: Integer types, promotion and undefined behaviour
order: 1
minutes: 18
interviewWeight: 3
topics: [c, integer types, integer promotion, undefined behaviour, overflow]
---

## concept
You know JavaScript and TypeScript, where a number is a 64-bit float and nothing ever "overflows" into nonsense. C is different: every value has a **fixed size**, the compiler quietly converts between sizes, and some mistakes are not errors at all but **undefined behaviour**: the standard says nothing about what happens, so the compiler may do anything.

This plugin compiles your C with **clang** and runs it inside Offerpath, in a WebAssembly sandbox on your own computer. The checks run with extra safety nets that a normal C program does not have: undefined behaviour, memory leaks and heap mistakes are caught and explained. In real C they often pass silently, which is why interviewers ask about them.

## step sizes-and-promotion
title: Fixed sizes, and what C converts behind your back
kind: read
minutes: 5

### concept
**Sizes.** The standard only gives minimums. `sizeof` tells you the size in bytes on *this* compiler.

| Type | Standard says | Usual 64-bit Linux/macOS | 64-bit Windows | This sandbox (32-bit WebAssembly) |
|---|---|---|---|---|
| `char` | 1 byte | 1 | 1 | 1 |
| `short` | at least 16 bits | 2 | 2 | 2 |
| `int` | at least 16 bits | 4 | 4 | 4 |
| `long` | at least 32 bits | **8** | **4** | 4 |
| `long long` | at least 64 bits | 8 | 8 | 8 |
| a pointer, `size_t` | – | 8 | 8 | **4** |

When the size matters, say so in the type: `int32_t`, `uint8_t`, `uint64_t` from `<stdint.h>`. Use `size_t` for sizes and array indexes (it is what `sizeof` and `strlen` return).

**Signed and unsigned.** `unsigned` types wrap around: `UINT_MAX + 1` is `0`, by definition. **Signed** overflow is *undefined behaviour*: `INT_MAX + 1` is not `INT_MIN`, it is a bug the compiler may assume never happens.

**Integer promotion.** In an expression, anything smaller than `int` (`char`, `short`, `uint8_t`) is first converted to `int`:

```c
uint8_t a = 200, b = 100;
int sum = a + b;        // 300: both were promoted to int before the +
uint8_t c = a + b;      // 44: 300 does not fit, so it is cut to 8 bits (300 - 256)
```

**The usual arithmetic conversions.** When the two sides of an operator have different types, C converts both to one type. Two rules catch people:

- `int` with `unsigned int` → both become **unsigned**. So `-1 < 1u` is **false**: `-1` becomes 4294967295.
- An integer with a `double` → both become `double`. But `5 / 2` is `2` (both are `int`); write `5 / 2.0`.

```c
size_t n = 0;
for (size_t i = 0; i < n - 1; i++) { ... }   // n - 1 is a huge unsigned number, not -1
```

**`char`** may be signed or unsigned: it depends on the compiler. Use `unsigned char` (or `uint8_t`) for bytes.

### interview
C only fixes minimum sizes, so I use the stdint types when the width matters and size_t for sizes. Values smaller than int are promoted to int in expressions, and when signed meets unsigned the signed side is converted to unsigned, which is why minus one is not less than one-u. Unsigned arithmetic wraps by definition; signed overflow is undefined behaviour.

## step predict-unsigned
title: Predict: signed meets unsigned
kind: predict
answer: 1
minutes: 2

### concept
```c
#include <stdio.h>
#include <string.h>

int main(void) {
  const char *word = "hi";
  int limit = -1;
  if (limit < strlen(word))
    printf("smaller\n");
  else
    printf("not smaller\n");
  return 0;
}
```

`strlen` returns a `size_t`, which is unsigned.

### task
What does this program print?

### choices
1. smaller
2. not smaller
3. It does not compile: you can't compare an int with a size_t.
4. Nothing: comparing them is undefined behaviour.

### why
`limit` is an `int` and `strlen(word)` is a `size_t` (unsigned). The usual arithmetic conversions turn `-1` into the largest unsigned value, so the comparison is "4294967295 < 2": false. It compiles (with a warning under `-Wsign-compare`), and it is well defined, just not what you meant. Compare as signed (cast the length to `int` when you know it fits) or keep both sides unsigned.

## step checked-add
title: Add two ints without undefined behaviour
kind: code
lang: c
check: lib
minutes: 6

### concept
**Undefined behaviour (UB)** means the C standard puts no requirement on what the program does. Signed overflow is the classic case:

```c
int next(int x) { return x + 1; }   // UB when x is INT_MAX
```

On most machines you will *see* it wrap to a negative number. But the compiler is allowed to assume UB never happens, and it optimises with that assumption:

```c
if (x + 1 < x) { /* "overflow happened" */ }   // an optimising compiler may delete this branch:
                                               // without overflow, x + 1 < x is never true
```

So a check written **after** the overflow is too late: the damage (the UB) is already done. Check **before** the operation, using the limits from `<limits.h>`:

- adding a positive `b` overflows when `a > INT_MAX - b`;
- adding a negative `b` overflows when `a < INT_MIN - b`.

Both comparisons are safe: `INT_MAX - b` cannot overflow when `b` is positive.

Other undefined behaviour you should be able to name: dividing by zero, shifting by the type's width or more, reading an uninitialised variable, dereferencing a null pointer, reading or writing outside an array, using memory after `free`, and modifying a variable twice in one expression (`i = i++`).

In this plugin UB is caught while your code runs and reported with its line. Real programs don't get that by default; you turn it on with `-fsanitize=undefined` (UBSan).

### interview
Signed integer overflow is undefined behaviour in C, so I never test for it after the fact: the compiler may assume it can't happen and remove my test. I check before the operation against INT_MAX and INT_MIN, or use the compiler's checked-arithmetic builtins. Unsigned types are different: they wrap, by definition. To find UB in tests I build with the undefined behaviour sanitizer.

### task
Write `bool checked_add(int a, int b, int *out)`:

- when `a + b` fits in an `int`, store the sum in `*out` and return `true`;
- when it would overflow (in either direction), return `false` and leave `*out` unchanged.

The starter adds first and checks afterwards. Run it and read what the sandbox says about the overflow line.

### hints
1. The starter computes the sum before it knows whether the sum fits. The addition itself is the undefined behaviour, so the test has to come first.
2. For a positive b, the sum is too big when a is greater than INT_MAX minus b. For a negative b, it is too small when a is less than INT_MIN minus b.
3. Only after both tests pass do the addition and the write through the out pointer.

## step midpoint
title: The binary search bug
kind: code
lang: c
check: lib
minutes: 5

### concept
A famous bug sat in many binary search implementations for decades:

```c
int mid = (lo + hi) / 2;     // overflows when lo + hi is more than INT_MAX
```

With small arrays nobody noticed. With two billion elements, `lo + hi` overflows, `mid` becomes negative, and the program reads far outside the array.

The fix keeps every intermediate value between `lo` and `hi`:

```c
int mid = lo + (hi - lo) / 2;   // hi - lo cannot overflow when 0 <= lo <= hi
```

The lesson is general: when you combine two valid values, the **intermediate** result can be invalid even though the final answer fits. The same happens with `a * b / c`, and with sizes: `count * sizeof(item)` can overflow before `malloc` ever sees it (which is why `calloc(count, size)` exists: it checks the multiplication).

### interview
The classic example is binary search: lo plus hi over two overflows for large indexes even though the midpoint itself fits. I write lo plus the half of hi minus lo, so every intermediate value stays in range. I look for the same pattern in size calculations, like a count times an element size before a malloc.

### task
Write `int midpoint(int lo, int hi)` for `0 <= lo <= hi`: the middle index, rounded down, with no overflow for any such values.

Then write `int find(const int *sorted, int n, int target)`: a binary search that returns the index of `target` in the sorted array, or `-1` when it is not there. Use your `midpoint`.

The starter's `find` is correct; its `midpoint` is the classic bug.

### hints
1. The sum of lo and hi can be larger than INT_MAX even when both are valid indexes.
2. The distance from lo to hi always fits. Take half of that distance and add it to lo.
