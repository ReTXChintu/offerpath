---
id: function-pointers
title: Function pointers and callbacks
order: 6
minutes: 20
interviewWeight: 2
topics: [c, function pointers, callbacks, qsort, void pointer]
---

## concept
In JavaScript you pass functions around all the time: `items.map(fn)`, `button.onclick = handler`. C can do it too. A function's name, used as a value, is a **pointer to its code**:

```c
int twice(int x) { return 2 * x; }

int (*fn)(int) = twice;      // fn points to a function that takes an int and returns an int
int y = fn(21);              // 42: call through the pointer
```

Read the declaration from the name outwards: `fn` is a pointer (`*fn`) to a function taking `(int)` and returning `int`. A `typedef` makes it readable:

```c
typedef int (*IntFn)(int);
IntFn fn = twice;
```

What C does **not** have is closures. A function pointer is only an address: it carries no captured variables. The next step shows how C code works around that.

## step callback-context
title: A callback with a context pointer
kind: code
lang: c
check: lib
minutes: 6

### concept
A JavaScript callback can use variables around it:

```js
let total = 0;
items.forEach((x) => { total += x; });   // the arrow function closes over total
```

A C function pointer can't. The standard pattern is to give every callback an extra **`void *` argument**, often called `ctx` or `user_data`, which the caller passes through untouched. The callback casts it back to whatever it really is:

```c
typedef void (*Visit)(int value, void *ctx);

void for_each(const int *a, size_t n, Visit visit, void *ctx) {
  for (size_t i = 0; i < n; i++) visit(a[i], ctx);
}

void add_to(int value, void *ctx) {
  int *total = ctx;          // void * converts to any object pointer without a cast in C
  *total += value;
}

int total = 0;
for_each(a, n, add_to, &total);
```

A function pointer plus a context pointer **is** a closure, built by hand. You see this pair in every C API that takes a callback: `pthread_create`, `qsort_r`, libuv, GTK signal handlers.

`void *` is the "pointer to anything": you can't dereference it or do arithmetic on it, and the compiler does not check that you cast it back to the right type. Getting that wrong is undefined behaviour.

### interview
C has function pointers but no closures. A callback API takes the function pointer together with a void-star context that it hands back on every call, and the callback casts the context to its real type. That pair does the job of a closure. The compiler can't check the cast, so the caller and the callback must agree on the context's type.

### task
Write three things:

- `for_each(const int *a, size_t n, Visit visit, void *ctx)`: call `visit(a[i], ctx)` for every element, in order.
- `count_above`: a `Visit` callback whose context is a `Tally *`. It adds 1 to `tally->count` for each value greater than `tally->limit`.
- `count_over(const int *a, size_t n, int limit)`: uses the two above and returns how many values are greater than `limit`.

The starter's callback ignores its context and counts in a global, so two counts get mixed up.

### hints
1. The starter keeps the count in one global variable that is never reset, and compares with a fixed limit.
2. Inside count_above, turn the context pointer into a pointer to Tally, then use its limit and its count.
3. In count_over, make a local Tally with the limit and a count of zero, pass its address as the context, and return its count afterwards.

## step qsort-compare
title: A comparator for qsort
kind: code
lang: c
check: lib
minutes: 7

### concept
The standard library sorts any array with one function, by taking a comparator as a function pointer:

```c
void qsort(void *base, size_t count, size_t size,
           int (*compare)(const void *, const void *));
```

`qsort` knows nothing about your element type: it gets the array as `void *`, the element size, and calls your comparator with **pointers to two elements**. The comparator returns a negative number, zero or a positive number (like `Array.prototype.sort`'s callback).

```c
static int by_age(const void *a, const void *b) {
  const Person *x = a, *y = b;            // cast the void pointers back
  return (x->age > y->age) - (x->age < y->age);
}

qsort(people, n, sizeof people[0], by_age);
```

Two classic mistakes:

- **`return x->age - y->age;`** overflows for values far apart (`INT_MAX - (-1)`), which is undefined behaviour and gives the wrong sign. The form `(a > b) - (a < b)` gives -1, 0 or 1 and cannot overflow.
- Casting to the wrong type. When the array holds **pointers** (`Person *people[]`), the comparator receives pointers **to pointers**: `const Person *const *x = a;`.

`qsort` is not stable: equal elements may come out in any order. If the order of ties matters, compare a second field.

### interview
qsort is generic through void pointers: it takes the base, the count, the element size and a comparator that receives pointers to two elements and returns negative, zero or positive. I never write the comparator as a subtraction, because that can overflow; I use a-greater-than-b minus a-less-than-b. qsort isn't stable, so I break ties with a second key when order matters.

### task
Players have a name and a score. Write:

- `by_score(const void *a, const void *b)`: orders players by **score, highest first**; players with the same score by **name, A to Z**.
- `sort_players(Player *players, size_t n)`: sorts the array with `qsort` and your comparator.

The starter subtracts the scores and has no rule for ties.

### hints
1. Subtracting two ints can overflow. Compare them with the less-than and greater-than operators and build -1, 0 or 1 from the two results.
2. Highest first means the comparator says "a comes first" when a's score is larger.
3. When the scores are equal, return what strcmp says about the two names.

## step dispatch-table
title: A table of functions
kind: code
lang: c
check: lib
minutes: 6

### concept
An array of function pointers replaces a long `switch`: look the handler up, call it. Interpreters, protocol parsers, device drivers and state machines are built this way.

```c
typedef int (*BinaryOp)(int, int);

typedef struct {
  char symbol;
  BinaryOp run;
} Op;

static const Op OPS[] = {
  {'+', add},
  {'-', subtract},
};
#define OP_COUNT (sizeof OPS / sizeof OPS[0])
```

`sizeof OPS / sizeof OPS[0]` is the number of entries. It works here because `OPS` is a real array in this scope (not a pointer), and it stays right when you add a row.

Calling through a function pointer that is `NULL` or uninitialised is undefined behaviour: on a desktop it usually crashes; on a microcontroller it jumps to address 0. Check before calling when a slot can be empty.

### interview
A dispatch table is an array of function pointers indexed or searched by a key: it replaces a switch and lets me add a case by adding a row. I size loops with sizeof the array over sizeof one element, and I check for a null entry before calling, since calling a null function pointer is undefined behaviour.

### task
Fix `calc(char symbol, int a, int b, int *out)`. It finds `symbol` in the table `OPS`, runs the operation and stores the result in `*out`.

- It returns `true` on success.
- It returns `false`, without touching `*out`, for a symbol that is not in the table, and for `/` or `%` when `b` is 0.

The starter walks one row too far and divides by zero.

### hints
1. How many rows does the table have, and which indexes does the starter's loop visit?
2. A loop over an array of N entries visits the indexes from 0 up to, but not including, N.
3. Before running a division or a remainder, test whether b is zero and return false.
