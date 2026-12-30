# C interview questions

Short model answers. Say them in your own words. Each one is something you practised in the lessons. The last group are scenario questions: a symptom, and what you would check.

## The language

### 1. What is undefined behaviour? Give examples.
Undefined behaviour means the C standard puts no requirement on what the program does: it may work, give a wrong result, crash, or behave differently after the next compiler update. The compiler is allowed to assume it never happens and optimise on that. Examples: signed integer overflow, dividing by zero, shifting by the type's width or more, reading an uninitialised variable, dereferencing a null or dangling pointer, reading or writing outside an array, a double free, and changing a variable twice in one expression. I find it in tests with `-fsanitize=undefined` and `-fsanitize=address`.

### 2. Why is signed overflow undefined but unsigned overflow not?
Unsigned arithmetic is defined to wrap around modulo two to the power of the width. Signed overflow was left undefined so compilers could assume it never happens, which lets them simplify loops and comparisons. The practical rule: check before the operation (`a > INT_MAX - b`), use a wider or unsigned type, or use the checked builtins (`__builtin_add_overflow`). A test written after the overflow is too late, and the compiler may remove it.

### 3. What are integer promotion and the usual arithmetic conversions?
In an expression, types smaller than `int` are promoted to `int` first. Then, when the two operands differ, both are converted to one common type: to `double` if either is a double, and to unsigned when a signed and an unsigned type of the same rank meet. That last rule is why `-1 < 1u` is false: the `-1` becomes a huge unsigned value. It bites in comparisons with `size_t`, such as a loop that counts down with an unsigned index.

### 4. What is the difference between an array and a pointer?
An array is a block of elements; a pointer is a variable holding an address. In most expressions an array's name decays to a pointer to its first element, which makes them look the same. The differences: `sizeof` an array is the whole block while `sizeof` a pointer is the size of an address; an array can't be reassigned; and a function parameter written `int a[]` is really a pointer, so the length must be passed separately.

### 5. How does pointer arithmetic work?
It counts in elements, not bytes: `p + 1` moves by `sizeof *p`. So `a[i]` is exactly `*(a + i)`. The difference of two pointers into the same array is a number of elements. I may form a pointer one past the last element but not dereference it, and I may not form one before the first element. Comparing or subtracting pointers into different arrays is undefined.

### 6. How are strings represented, and what goes wrong with them?
A string is a char array ending in a zero byte; the length is not stored, so every function walks to the terminator. A buffer needs the length plus one. The usual bugs are a buffer one byte short, a missing terminator (`strncpy` leaves one out when the source fills the buffer), and unbounded copies with `strcpy` or `sprintf`. I use `snprintf` or a bounded copy that always terminates and reports truncation, and I never pass user input as a format string.

### 7. What is struct padding, and why should I care?
The compiler inserts unused bytes so that each field sits at a multiple of its alignment and the struct's size is a multiple of its strictest alignment. Field order therefore changes the size; ordering from the largest type to the smallest removes most padding. It matters for memory and cache use with many objects, and for correctness: `memcmp` on structs compares padding bytes too, and writing a struct raw to a file or socket depends on the compiler's layout and the machine's byte order.

### 8. What do const, static and extern mean?
`const` says an object won't be modified through this name; in parameters, `const char *s` promises the function only reads. `static` at file scope gives a function or variable internal linkage, private to its file; inside a function it makes a variable keep its value between calls. `extern` declares a variable that is defined in another file. A header holds declarations, the source file the one definition.

### 9. What is the difference between a declaration and a definition?
A declaration tells the compiler a name and its type; a definition creates the object or gives the function's body. There can be many declarations but exactly one definition in the program. That's why a header declares a global with `extern` and one source file defines it: a definition in a header is repeated in every file that includes it, and the linker reports a duplicate symbol.

### 10. Why are macros dangerous, and when do you still use them?
A macro is text substitution, with no types and no scope. Without parentheses around the parameters and the body, operator precedence breaks it; an argument with a side effect is evaluated once per use; and a multi-statement macro needs `do { } while (0)` to act as one statement. I use a `static inline` function wherever a function will do, and keep macros for compile-time constants, conditional compilation, include guards, and things only the preprocessor can do, like `__FILE__` and `__LINE__`.

## Memory

### 11. What is the difference between the stack and the heap?
The stack holds a function's locals and parameters. Allocation is moving a pointer, it is freed automatically on return, and it is small, a few megabytes per thread. The heap is managed by hand with `malloc` and `free`, is slower per allocation, is as large as memory allows, and lives until I free it. So data that must outlive the function, or is large, or whose size is only known at run time, goes on the heap.

### 12. What happens if you return a pointer to a local variable?
The local's lifetime ends when the function returns, so the pointer dangles and using it is undefined behaviour. It often appears to work because the stack isn't cleared, until the next call reuses that memory. The fixes are to allocate on the heap and document that the caller frees it, to write into a buffer the caller passes with its size, or, with care, to use static storage.

### 13. malloc, calloc and realloc: what are the differences?
`malloc(n)` returns n uninitialised bytes. `calloc(count, size)` returns zeroed memory and checks the multiplication for overflow. `realloc(p, n)` resizes: it may move the block, in which case the old pointer is invalid, and on failure it returns NULL and leaves the old block alone. So I assign `realloc`'s result to a temporary first; assigning it straight back to the same pointer leaks the block on failure. All three can return NULL.

### 14. What are memory leaks, dangling pointers and double frees?
A leak is heap memory that is no longer reachable and was never freed. A dangling pointer points to memory whose lifetime has ended, after `free` or after a function returned; using it is a use after free. A double free releases the same block twice and corrupts the allocator's bookkeeping. I prevent them with clear ownership (one owner frees each block), a create and destroy pair for each type, freeing members before the struct, and setting a pointer to NULL after freeing when it stays in scope.

### 15. What is a function pointer, and how does C do callbacks without closures?
A function pointer holds the address of a function with a given signature, and can be called through. C has no closures, so callback APIs take a `void *` context alongside the function pointer and pass it back on every call; the callback casts it to its real type. `qsort`'s comparator is the standard example of a function pointer; `pthread_create` and most event libraries use the function plus context pair.

### 16. How would you implement a dynamic array? What is the cost of appending?
A struct with a data pointer, a length and a capacity. Appending writes at the end; when it's full I `realloc` to double the capacity. Doubling makes appends amortised O(1), because each element is copied a constant number of times on average, while growing by one would be O(n) per append. Indexing is O(1). Pointers into the array are invalid after any append that reallocates.

### 17. How does a hash table work? What is its worst case?
A hash function maps the key to a bucket index. Collisions are handled by chaining (a list per bucket) or open addressing (probing for another slot). Lookup, insert and delete are O(1) on average and O(n) in the worst case, when many keys collide. To keep chains short the table resizes and rehashes when the load factor passes about 0.75. For string keys I compare with `strcmp`, and the table owns copies of its keys.

## What would you check?

### 18. A server's memory grows slowly until it is killed every few days. What do you check?
That pattern is a leak on a path that runs per request. I would first confirm it with the process's memory over time against request counts, then reproduce it under load with LeakSanitizer (or Valgrind, or heap profiling such as jemalloc's) to get the allocation stack that grows. In the code I look at early returns and error paths that skip cleanup, containers that are appended to and never trimmed (a cache with no limit is a leak in practice), and `realloc` results assigned straight back. I'd fix the path, add a test that runs it in a loop under the leak checker, and watch memory after the release.

### 19. A program crashes only in the release build, not in debug. What do you suspect?
Undefined behaviour that the optimiser now exploits, or a difference in memory layout. The usual suspects: an uninitialised variable (debug builds often zero or pattern-fill memory), a buffer overflow that lands on padding in debug and on something live in release, signed overflow or a missing return that the optimiser assumes away, and code inside an `assert` that disappears with `NDEBUG`. I'd build the release configuration with AddressSanitizer and UBSan, turn warnings up (`-Wall -Wextra`), and check every `assert` for side effects.

### 20. A crash happens inside free(), far from any code that looks wrong. How do you find the cause?
A crash in `free` or `malloc` usually means the heap was corrupted earlier: a write past the end of a block overwrote the allocator's metadata, or a block was freed twice, or a pointer that never came from `malloc` was freed. The crash site is just where the damage was noticed. I'd run under AddressSanitizer, which stops at the bad write itself and prints where the block was allocated and freed. Without it, I'd bisect with a debug allocator that puts guard bytes around blocks.

### 21. A function works with short input and corrupts data with long input. What do you check?
A fixed-size buffer being overrun. I look for `strcpy`, `strcat`, `sprintf`, `gets` and `scanf("%s")`, for `strncpy` without a terminator, for sizes computed as the length without the plus one, and for loops with `<=` where `<` is meant. I replace them with bounded versions that take the capacity and report truncation, validate the input length at the boundary, and add a test with input at exactly the buffer size and one more.

### 22. Two threads call the same formatting function and sometimes get each other's text. Why?
The function returns a pointer to a static buffer, or uses one inside, so all callers share one result; `strtok`, `asctime` and `localtime` have this flaw. Even on one thread, two calls in one expression alias each other. The fix is the reentrant design: the caller passes the buffer and its size (`strtok_r`, `localtime_r`), so nothing is shared.
