---
id: pointers
title: Pointers and arrays
order: 2
minutes: 16
interviewWeight: 3
topics: [c, pointers, arrays, pointer arithmetic, array decay]
---

## concept
A **pointer** is a value that holds the address of another value, plus a type that says what lives at that address.

```c
int x = 7;
int *p = &x;    // & gives the address of x
*p = 8;         // * follows the address: x is now 8
```

In JavaScript, objects are passed "by reference" and numbers by value, and you can't choose. In C **everything is passed by value**, and you choose: to let a function change your variable, pass its address.

## step predict-decay
title: "Predict: an array as a function argument"
kind: predict
answer: 1
minutes: 3

### concept
An array is a block of elements side by side. In almost every expression its name **decays** to a pointer to its first element: `a` means `&a[0]`. The exceptions are `sizeof(a)` and `&a`.

A function parameter written `int a[10]` or `int a[]` is really `int *a`: the size is ignored, and the function receives only the address. That is why C functions take the length as a separate argument.

```c
#include <stdio.h>

void show(int a[10]) {
  printf("%zu\n", sizeof(a) / sizeof(a[0]));
}

int main(void) {
  int a[10] = {0};
  printf("%zu\n", sizeof(a) / sizeof(a[0]));
  show(a);
  return 0;
}
```

In this sandbox an `int` and a pointer are both 4 bytes. On a 64-bit computer a pointer is 8 bytes.

### task
What does the program print here?

### choices
1. 10 and 10
2. 10 and 1 (it would be 10 and 2 on a 64-bit computer)
3. 40 and 40
4. It does not compile: an array can't be passed to a function.

### why
In `main`, `a` is a real array of 10 ints: `sizeof(a)` is 40, divided by 4 gives 10. Inside `show`, the parameter is a pointer, whatever the brackets say: `sizeof(a)` is the size of a pointer (4 here, 8 on a 64-bit computer), so the "length" comes out as 1 (or 2). The compiler even warns about it. `sizeof(a) / sizeof(a[0])` only works where the array itself is declared; everywhere else, pass the length.

## step swap
title: Change the caller's variables
kind: code
lang: c
check: lib
minutes: 5

### concept
A function gets **copies** of its arguments. To change a variable that belongs to the caller, the function needs its address:

```c
void set_to_zero(int *n) { *n = 0; }

int count = 5;
set_to_zero(&count);   // count is 0 now
```

The pointer itself is also a copy. Changing where the copy points changes nothing for the caller; changing **what it points to** does:

```c
void broken(int *n) { int zero = 0; n = &zero; }   // only the local copy of the pointer moves
```

The same idea gives C functions "more than one return value": the caller passes addresses to write the results into. These are called **out-parameters**.

```c
bool divide(int a, int b, int *quotient, int *remainder);
```

### interview
C passes everything by value, also pointers. To let a function change the caller's variable I pass its address and the function writes through the pointer. Assigning to the pointer parameter itself only changes the local copy. Out-parameters are how a C function returns several results, usually with a bool or an error code as the real return value.

### task
Fix `swap_ints(int *a, int *b)` so the two **ints** the pointers point to are exchanged.

Then write `min_max(const int *a, size_t n, int *min, int *max)`: store the smallest and the largest of the `n` values through the two out-parameters and return `true`. For `n == 0` return `false` and write nothing.

### hints
1. The starter's swap exchanges the two pointer copies. The caller's ints never change.
2. Read the int behind a into a temporary int, write the int behind b through a, then write the temporary through b.
3. For min_max, begin with the first element as both the smallest and the largest, then walk the rest. Write through the out pointers at the end.

## step ranges
title: Pointer arithmetic and half-open ranges
kind: code
lang: c
check: lib
minutes: 6

### concept
Adding 1 to a pointer moves it by **one element**, not one byte: for an `int *`, `p + 1` is 4 bytes further. That is what makes `a[i]` work: it is exactly `*(a + i)`.

```c
int a[5] = {10, 20, 30, 40, 50};
int *p = a;        // points to a[0]
p += 2;            // points to a[2]
int *end = a + 5;  // one past the last element: allowed to hold, not to follow
long count = end - p;   // 3: the difference of two pointers is a number of elements
```

Rules the standard gives, and interviewers ask:

- You may form a pointer to any element and to **one past the last**. You may not dereference that one-past pointer.
- Forming a pointer **before** the first element or further past the end is undefined behaviour, even if you never follow it.
- Subtracting or comparing (`<`) pointers is only defined inside one array.

The **half-open range** `[begin, end)` uses this: `begin` points to the first element, `end` one past the last. The loop is `for (p = begin; p != end; p++)`, the length is `end - begin`, and an empty range is `begin == end`. C++ iterators work the same way.

### interview
Pointer arithmetic counts in elements, so a-sub-i is the same as star of a plus i. I can point one past the end of an array but not dereference it, and I can't even form a pointer before the start. I write ranges half-open, begin inclusive and end exclusive, which makes the length end minus begin and the empty range begin equals end.

### task
Write two functions:

- `int sum_range(const int *begin, const int *end)`: the sum of the ints in the half-open range `[begin, end)`.
- `void reverse(int *a, size_t n)`: reverse the `n` ints in place, with two pointers that walk toward each other. `n` can be 0.

The starter reads and writes one element too far in both. The checked heap notices the write.

### hints
1. In a half-open range the end pointer is not part of the range. Which comparison does the starter's loop use?
2. In reverse, the last element is at a plus n minus 1, not at a plus n.
3. With n equal to 0 there is no last element at all, and a pointer before the start must not even be formed. Return early.
