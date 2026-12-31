---
id: structs
title: Structs, unions, padding and alignment
order: 4
minutes: 16
interviewWeight: 2
topics: [c, structs, unions, padding, alignment, sizeof]
---

## concept
A `struct` groups values into one block of memory, like a TypeScript object type with a fixed layout. There is no hidden header and no hash table: the fields sit in memory **in the order you wrote them**, and you can ask for every size and position.

```c
typedef struct {
  int id;
  double price;
} Item;

Item a = {.id = 1, .price = 9.5};   // designated initialisers
Item b = a;                         // copies every byte: b is independent of a
Item *p = &a;
p->price = 10.0;                    // p->price is short for (*p).price
```

Assigning a struct copies it whole. That copy is **shallow**: a pointer inside it is copied as an address, so both structs then point at the same memory.

## step predict-padding
title: "Predict: the size of a struct"
kind: predict
answer: 2
minutes: 3

### concept
Every type has an **alignment**: its address must be a multiple of that number. An `int` (4 bytes) must start at a multiple of 4, a `double` at a multiple of 8, a `char` anywhere. The CPU reads aligned values faster, and some CPUs refuse unaligned ones.

To keep each field aligned, the compiler inserts unused bytes, called **padding**, between fields. It also pads the **end** of the struct so that its size is a multiple of its strictest alignment (otherwise an array of them would misalign the second element).

```c
#include <stdio.h>

struct A { char c; int n; char d; };
struct B { int n; char c; char d; };

int main(void) {
  printf("%zu %zu\n", sizeof(struct A), sizeof(struct B));
  return 0;
}
```

### task
What does it print? (`char` is 1 byte, `int` is 4.)

### choices
1. 6 6
2. 8 8
3. 12 8
4. 12 12

### why
`struct A`: `c` at offset 0, then 3 bytes of padding so `n` starts at 4, `d` at 8, then 3 bytes of padding at the end to make the size a multiple of 4: **12**. `struct B`: `n` at 0, `c` at 4, `d` at 5, then 2 bytes of end padding: **8**. Same fields, different order, a third less memory. Ordering fields from the largest alignment to the smallest gives the least padding.

## step field-order
title: Reorder fields to remove padding
kind: code
lang: c
check: lib
minutes: 5

### concept
Tools for looking at a layout:

- `sizeof(T)`: the size in bytes, padding included;
- `_Alignof(T)` (or `alignof` with `<stdalign.h>`): the alignment;
- `offsetof(T, field)` from `<stddef.h>`: where a field starts.

Rules of thumb:

- A struct's alignment is the largest alignment among its fields.
- Its size is a multiple of that alignment.
- **Order fields from the largest to the smallest** and the padding in between disappears.

Padding matters when you have millions of structs (cache misses cost more than the bytes), when you write a struct to a file or a socket, and when you compare them: **`memcmp` on two structs also compares the padding bytes**, which hold whatever was in memory before. Compare field by field. For the same reason, a struct on the wire is written field by field, never as one block.

### interview
The compiler pads structs so each field is aligned and the total size is a multiple of the largest alignment. Field order changes the size, so I order from the largest type to the smallest for hot or numerous structs. I don't memcmp structs or write them raw to a file or the network, because padding bytes are unspecified and layouts differ between compilers.

### task
`Order` holds the same five fields a trading system keeps per order, in a wasteful order: it takes 32 bytes.

Reorder the fields (keep their names and types) so that `sizeof(Order)` is **16**.

Then write `bool order_same(const Order *a, const Order *b)`: `true` when all five fields are equal. Compare the fields, not the bytes.

### hints
1. The double needs an address that is a multiple of 8. Whatever comes before it is padded up to that.
2. Put the 8-byte field first, then the 4-byte one, then the 2-byte one, then the two single bytes: 8 + 4 + 2 + 1 + 1 is 16, with no gap.
3. For order_same, compare each of the five fields with the equality operator and combine the results.

## step tagged-union
title: A tagged union
kind: code
lang: c
check: lib
minutes: 6

### concept
A `union` looks like a struct, but all its fields **share the same memory**: it is as big as its largest field and holds one of them at a time.

```c
union Value { int i; double d; };   // 8 bytes: either an int or a double
```

A union does not remember which field is in use. Reading a different field than the one you wrote last gives you the bytes reinterpreted, usually garbage. So unions are almost always paired with a **tag**: an enum that says what is inside. This is C's version of a TypeScript discriminated union.

```c
typedef enum { VALUE_INT, VALUE_TEXT } ValueKind;

typedef struct {
  ValueKind kind;          // the tag
  union {
    int number;
    const char *text;
  } as;
} Value;

switch (v->kind) {
  case VALUE_INT:  printf("%d", v->as.number); break;
  case VALUE_TEXT: printf("%s", v->as.text);   break;
}
```

Unlike TypeScript, the compiler does not stop you from reading `v->as.text` when the tag says `VALUE_INT`. The discipline is yours: always switch on the tag, and handle every case (compilers warn about a missing enum case in a `switch` without `default`).

### interview
A union overlays its members in the same memory, so it holds one at a time and is as large as the biggest. I pair it with an enum tag and switch on the tag before touching the union: a tagged union, the C form of a discriminated union. It saves memory for variants, and it's how interpreters and protocol parsers represent a value that can be several types.

### task
`Shape` is a tagged union of a circle, a rectangle and a triangle. Fix `shape_area` so that it returns:

- circle: `PI * r * r`;
- rectangle: `w * h`;
- triangle: `base * height / 2`;
- any other tag: `-1.0`.

The starter reads the wrong member for the circle and has no case for the triangle.

### hints
1. For a circle, which member of the union was written? The starter reads the rectangle's fields instead, so it gets the radius by luck of the layout and then whatever bytes follow.
2. Add a case for the triangle that reads the triangle member.
3. A tag that is none of the three must reach a return of minus one, not fall into another case.
