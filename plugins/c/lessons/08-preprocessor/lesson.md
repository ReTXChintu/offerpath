---
id: preprocessor
title: The preprocessor and macro pitfalls
order: 8
minutes: 14
interviewWeight: 2
topics: [c, preprocessor, macros, include guards, inline functions]
---

## concept
Before the compiler sees your C, the **preprocessor** runs over the text. Every line that starts with `#` is an instruction to it:

- `#include "file.h"` pastes the file's text in place;
- `#define NAME text` replaces `NAME` with `text` everywhere after it;
- `#if`, `#ifdef`, `#ifndef`, `#else`, `#endif` keep or drop blocks of text.

The preprocessor does **text replacement**. It knows nothing about types, scopes or operator precedence. That is why macros are both powerful and a rich source of bugs.

## step predict-square
title: "Predict: a macro is text, not a function"
kind: predict
answer: 1
minutes: 2

### concept
```c
#include <stdio.h>

#define SQUARE(x) x * x

int main(void) {
  printf("%d\n", SQUARE(1 + 2));
  return 0;
}
```

### task
What does it print?

### choices
1. 9
2. 5
3. 6
4. It does not compile.

### why
The macro pastes its argument as text: `SQUARE(1 + 2)` becomes `1 + 2 * 1 + 2`. Multiplication binds tighter than addition, so that is `1 + 2 + 2`, which is 5. A function would evaluate `1 + 2` first and square 3. The fix is to put parentheses around every use of the parameter and around the whole body: `((x) * (x))`.

## step macro-parens
title: "Parentheses, and when to use a function instead"
kind: code
lang: c
check: lib
minutes: 6

### concept
Two rules make an expression macro safe against operator precedence:

```c
#define SQUARE(x) ((x) * (x))
//                 ^ ^   ^ ^   around each use of the parameter
//                ^         ^  around the whole body
```

The inner parentheses protect the argument (`SQUARE(1 + 2)`), the outer ones protect the result (`100 / SQUARE(5)`).

One problem parentheses can't fix: **an argument is pasted once per use, so it is evaluated once per use.**

```c
#define MAX(a, b) ((a) > (b) ? (a) : (b))
int i = 5;
int m = MAX(i++, 3);      // becomes ((i++) > (3) ? (i++) : (3)): i is incremented twice
```

The answer is to not use a macro. A **`static inline` function** is as fast (the compiler inlines it), evaluates each argument exactly once, and is type-checked:

```c
static inline int max_int(int a, int b) { return a > b ? a : b; }
```

Keep macros for what functions can't do: constants needed at compile time, conditional compilation, working with any type, and using `__FILE__`, `__LINE__` or stringification (`#x`).

### interview
A macro is text substitution, so I parenthesise every parameter and the whole body to protect against precedence. That still leaves double evaluation: an argument with a side effect, like i plus plus, runs once per use. So for anything that behaves like a function I write a static inline function, which is type-checked and evaluates its arguments once. I keep macros for compile-time constants, conditional compilation and things like file and line.

### task
1. Fix the macros `SQUARE(x)` and `DOUBLE(x)` so they give the right result for any expression.
2. Write `max_int(int a, int b)` as a `static inline` function, to replace a `MAX` macro: its arguments must be evaluated exactly once.

### hints
1. Expand the starter's macros by hand for an argument like 1 + 2, and for a use like 100 divided by the macro.
2. Put parentheses around each use of the parameter, and around the whole replacement text.
3. max_int is an ordinary function with the words static and inline in front: the larger of its two parameters.

## step statement-macro
title: A macro that is a statement
kind: code
lang: c
check: lib
minutes: 6

### concept
A macro that expands to **several statements** breaks as soon as it is used without braces:

```c
#define SWAP_INT(a, b) int t = a; a = b; b = t;

if (x > y)
  SWAP_INT(x, y);      // only "int t = x;" belongs to the if: the rest always runs
```

Wrapping the body in `{ ... }` is not enough either, because of the semicolon the caller writes:

```c
#define SWAP_INT(a, b) { int t = a; a = b; b = t; }

if (x > y)
  SWAP_INT(x, y);      // expands to { ... };  the lone ; ends the if
else                   // error: 'else' without a previous 'if'
  ...
```

The idiom every C codebase uses is **`do { ... } while (0)`**: one statement that needs the caller's semicolon to be complete, runs its body exactly once, and works in any `if`/`else`.

```c
#define SWAP_INT(a, b) do { int t = (a); (a) = (b); (b) = t; } while (0)
```

Two more macros you will meet everywhere:

```c
#define ARRAY_LEN(a) (sizeof(a) / sizeof((a)[0]))   // only for real arrays, not pointers

#ifndef CONFIG_H      // an include guard: the header's text is used once per file,
#define CONFIG_H      // however many times it is included
...
#endif
```

### interview
A multi-statement macro has to behave like one statement, so I wrap it in do, braces, while zero: it takes the caller's semicolon and works inside an if-else without braces. Plain braces break because the semicolon after them ends the if. And every header gets an include guard, or pragma once, so including it twice doesn't redefine things.

### task
Fix the two macros so the checks compile and pass:

- `SWAP_INT(a, b)` exchanges two `int` variables, and works as the single statement of an `if` that has an `else`;
- `ARRAY_LEN(a)` gives the number of elements of an array, also inside a larger expression such as `ARRAY_LEN(a) * 2` or `10 % ARRAY_LEN(a)`.

With the starter, the checks do not even compile: read the compiler's message.

### hints
1. The checks use SWAP_INT as the only statement after an if, followed by a semicolon and an else. What does the starter's macro leave between the closing brace and the else?
2. Wrap the statements in a do block that ends with while (0), with no semicolon at the end of the macro.
3. ARRAY_LEN is an expression macro: it needs parentheses around the whole division, like SQUARE did.
