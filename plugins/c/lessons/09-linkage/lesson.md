---
id: linkage
title: "const, static, extern and headers"
order: 9
minutes: 18
interviewWeight: 2
topics: [c, const, static, extern, linkage, header files, include guards]
---

## concept
A C program is built from **translation units**: each `.c` file, with everything it `#include`s pasted in, is compiled on its own into an object file. The **linker** then joins the object files and matches every use of a name with its one definition.

Three keywords control what a name means across that boundary: `const` (may this be changed?), `static` (is this name private to its file?) and `extern` (this name is defined somewhere else).

## step predict-const
title: "Predict: which const is which"
kind: predict
answer: 2
minutes: 3

### concept
`const` applies to what is on its **left**; if nothing is on its left, to what is on its right. Read the declaration from the name backwards:

```c
const char *a;         // a is a pointer to const char: the chars can't be changed through a
char *const b = buf;   // b is a const pointer to char: b can't point elsewhere
const char *const c = buf;   // both
```

```c
void demo(char *buf) {
  const char *a = buf;
  char *const b = buf;

  a = "other";     // line 1
  a[0] = 'X';      // line 2
  b[0] = 'X';      // line 3
  b = "other";     // line 4
}
```

### task
Which lines does the compiler refuse?

### choices
1. Lines 1 and 3
2. Lines 1 and 4
3. Lines 2 and 4
4. Lines 2 and 3

### why
`a` is a pointer to **const char**: the pointer may move (line 1 is fine), the chars may not be written through it (line 2 is refused). `b` is a **const pointer**: the chars may be written (line 3 is fine), the pointer may not be reassigned (line 4 is refused). In function parameters you almost always want the first kind: `const char *s` promises the caller that the function only reads the string.

## step const-correct
title: Say what a function changes
kind: code
lang: c
check: lib
minutes: 6

### concept
`const` in a parameter is a promise, and the compiler enforces it:

```c
size_t length(const char *s);    // will not change the string
void make_upper(char *s);        // will change it
```

Why it matters:

- **Callers can pass more.** A `const char *` parameter accepts both `char *` and `const char *`. A plain `char *` parameter can't take a string literal or a const buffer without a cast.
- **Readers learn the direction of data** from the signature alone: inputs are `const T *`, outputs are `T *`.
- **Mistakes become compile errors.** Writing through a `const` pointer does not compile.

"Const-correct" code puts `const` on every pointer the function only reads. A function that returns a pointer **into** its const argument returns a `const` pointer too.

Casting `const` away (`(char *)s`) and then writing is undefined behaviour when the object really is const (a string literal lives in read-only memory). A cast like that in a review is a red flag: the signature is lying.

### interview
I mark every pointer parameter that is only read as pointer-to-const. It documents intent, lets callers pass const data and literals, and turns accidental writes into compile errors. A function that modifies its argument takes a non-const pointer, honestly. I don't cast const away: writing to an object that was defined const is undefined behaviour.

### task
The three functions work, but their signatures lie. Fix the signatures, not the logic:

- `count_char` only reads `s`: take a pointer to const.
- `skip_spaces` only reads `s` and returns a pointer into it: take and return a pointer to const.
- `make_upper` changes the string: take a plain `char *`, and remove the cast that hides it.

### hints
1. For each function ask one question: does it write through this pointer? If not, the pointed-to type gets a const.
2. skip_spaces returns a position inside the string it was given. If the input is const, the result has to be const as well.
3. make_upper writes to the string, so its parameter must not be const. With the honest type, the cast inside it is no longer needed.

## step header-and-source
title: A header and its source file
kind: code
lang: c
check: lib
minutes: 9

### concept
A **declaration** tells the compiler that a name exists and what its type is. A **definition** creates the thing: it reserves the variable's memory or gives the function's body.

```c
extern int total;              // declaration: defined in some other file
int total = 0;                 // definition: exactly one in the whole program
int next(void);                // declaration (a prototype)
int next(void) { return 1; }   // definition
```

**Linkage** is whether a name is visible to other files:

- A function or a global variable has **external linkage** by default: the linker sees it, and every file can use it.
- `static` at file scope gives **internal linkage**: the name is private to this `.c` file. Two files can each have their own `static int clamp(...)`.

So the rules for a module are:

| In the header (`counter.h`) | In the source (`counter.c`) |
|---|---|
| An **include guard** | `#include "counter.h"` (so the compiler checks they agree) |
| Types, macros | The **definitions** of the functions |
| Function **prototypes** | The **one definition** of each global variable |
| `extern` **declarations** of shared variables | `static` on every helper other files don't need |

A header is pasted into every file that includes it. If it **defines** a variable, each of those files gets its own definition, and the linker reports a duplicate symbol. If it has no include guard, including it twice (directly, and through another header) defines its types twice.

`static` has a second meaning **inside a function**: the variable keeps its value between calls (it lives for the whole program, like a global, but only that function can name it).

### interview
A header holds declarations: types, prototypes and extern declarations of shared variables, inside an include guard. The source file holds the definitions, exactly one per name, and marks its helpers static so they have internal linkage and can't clash with other files. Defining a variable in a header gives every including file its own copy and a duplicate-symbol error at link time.

### task
This step has **two files in one editor**, split by the `// ==== file: ... ====` lines. Keep those lines.

The program also has `report.c` (which you don't see): it includes `counter.h`, reads `counter_total`, and has its own private `clamp` function. With the starter, the program does not build. Fix `counter.h` and `counter.c`:

1. Give the header an **include guard**.
2. The header must only **declare** `counter_total`; `counter.c` defines it.
3. `clamp` is a helper of `counter.c`: make it **private to that file**, and take it out of the header.

Fix one error, run again, read the next one: that is how a real build goes.

### hints
1. The header is included more than once in the same file (directly and through report.h). Without a guard its typedef is seen twice. Wrap the whole header in the ifndef, define, endif trio.
2. A line in a header that gives a variable a value is a definition, repeated in every file that includes it. In the header write the declaration with extern; put the one definition in counter.c.
3. report.c has its own clamp. Remove clamp's prototype from the header and put static in front of its definition in counter.c.
