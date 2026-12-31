---
id: generics
title: Generics
order: 9
minutes: 15
interviewWeight: 2
topics: [go, golang, generics]
---

## step map-filter
title: Map and Group
kind: code
lang: go
check: lib
minutes: 7

### concept
Type parameters stand in square brackets, and each has a **constraint** that says what may be put in:

```go
func First[T any](items []T) (T, bool) {
	if len(items) == 0 {
		var zero T          // the zero value of whatever T is
		return zero, false
	}
	return items[0], true
}

n, ok := First([]int{4, 5})    // T is inferred
```

- `any`: every type. You can store and pass it, but not compare or add it.
- `comparable`: types with `==`, which is what map keys need.

A generic function has no `.map` to hang on, because slices have no methods. The standard library has `slices` and `maps`, but on purpose no `Map` or `Filter`: a plain loop is the usual style. Writing them is still the standard interview exercise.

Unlike TypeScript, Go doesn't erase types: inside, `T` is real, and `[]T` is a real `[]int`.

Types can have parameters too, `type Stack[T any] struct { items []T }`, and since Go 1.27 a method can have some of its own.

### interview
Generics take type parameters with constraints: any for everything, comparable for map keys, or an interface that lists allowed types. I use them for containers and helpers where the code is the same for every type. When the behaviour differs per type, I use an interface with methods.

### task
Write two generic functions:

- `Map(items, f)` returns a new slice with `f` applied to each item. The result's type may differ from the item's;
- `GroupBy(items, key)` returns a map from a key to the items with this key, in their order. Any type that can be a map key works.

### hints
1. Map needs two type parameters: one for what goes in and one for what comes out.
2. For GroupBy the type of the key needs a stricter constraint than the type of the items.
3. Appending to the entry of a missing key works, because it reads as a nil slice.

## step sum
title: A constraint of your own
kind: code
lang: go
check: lib
minutes: 8

### concept
With `any` you can't write `a + b`: the compiler doesn't know that `T` can be added. A constraint can list the types that are allowed:

```go
type Number interface {
	~int | ~int64 | ~float64
}
```

The **`~`** means "and every type whose underlying type is this". Without it, `type Paise int` would be refused, although it is an `int` inside.

Ready ones: `cmp.Ordered` for everything that works with `<` (numbers and strings), `comparable` for `==`.

A generic **type** repeats its parameters on the receiver:

```go
type Set[T comparable] struct{ m map[T]struct{} }

func (s *Set[T]) Has(v T) bool { _, ok := s.m[v]; return ok }
```

`struct{}` is the empty struct. It takes no memory, so `map[T]struct{}` is the usual way to write a set.

### interview
Constraints are interfaces that can list types; the tilde includes named types with that underlying type. For ordered things I use cmp.Ordered. I don't reach for generics first: if one concrete type is enough, or an interface with a method says it better, I use that.

### task
- `Sum(items)` adds up numbers of any of these kinds: `int`, `int64`, `float64`, **and types built on them**, such as `type Paise int`. The result has the item's type.
- `MaxBy(items, value)` returns the item with the largest `value(item)`, and `false` for an empty list. The value can be anything that works with `<`. For equal values the first item wins.

### hints
1. The starter's constraint lists the types exactly. One character in front of each type also lets named types in.
2. For the value in MaxBy there is a ready constraint in package cmp.
3. For the empty list, return a variable of the item's type that was declared without a value.
