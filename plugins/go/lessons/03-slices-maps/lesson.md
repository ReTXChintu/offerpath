---
id: slices-maps
title: Slices and maps
order: 3
minutes: 24
interviewWeight: 3
topics: [go, golang, slices, maps]
---

## step append-aliasing
title: What append really does
kind: predict
minutes: 7
answer: 1

### concept
A JavaScript array is an object that grows. A Go **slice** is a small value with three parts: a **pointer** into an array, a **length** and a **capacity**. The elements live in the array behind it.

```go
a := []int{1, 2, 3, 4}
b := a[:2]            // no copy: same array
len(b), cap(b)        // 2, 4
```

`b` is a window on `a`'s array. It shows 2 elements, but there is room for 4 before the array ends.

`append(s, x)` returns a **new slice value**, which is why you always write `s = append(s, x)`:

- **room left** (`len < cap`): it writes into the *same* array, just after the end of `s`;
- **no room**: it makes a bigger array (about double), copies the elements, and the result no longer shares anything.

So two slices of the same array can overwrite each other, and whether they do depends on the capacity. That is the most famous trap of the language.

When you want a slice of your own, copy it: `slices.Clone(s)`, or `append([]int(nil), s...)`.

### interview
A slice is a header with a pointer, a length and a capacity over a backing array. Slicing shares the array. Append writes in place while there is capacity and reallocates when there isn't, so after an append two slices may or may not share memory. I always use append's result, and I clone when I keep a slice that someone else may change.

### task
What does this print?

```go
all := []string{"a", "b", "c", "d"}
first := all[:2]
first = append(first, "X")

fmt.Println(all, len(first), cap(first))
```

### choices
1. `[a b c d] 3 4`
2. `[a b X d] 3 4`
3. `[a b X c d] 3 5`
4. `[a b c d] 3 3`

### why
`first` has length 2 and capacity 4, because `all`'s array goes on after it. There is room, so `append` writes `"X"` into the shared array, at the place where `all` keeps `"c"`. With `all[:2:2]` the capacity would be 2, and `append` would have had to copy.

## step pages
title: Pages that can't overwrite each other
kind: code
lang: go
check: lib
minutes: 9

### concept
A **full slice expression** has a third number that limits the capacity:

```go
part := s[low:high:max]   // len = high-low, cap = max-low
```

With `max` equal to `high` the slice has no room behind it. The first `append` copies, and the neighbour's elements are safe. It costs nothing until somebody appends.

Loops come in one word, `for`:

```go
for i := 0; i < len(s); i += 2 { … }   // the classic one
for i, v := range s { … }              // index and a copy of the element
for i := range 3 { … }                 // 0, 1, 2
for condition { … }                    // while
```

`min(a, b)` and `max(a, b)` are built in.

Slicing past the length is a **panic** at run time (`slice bounds out of range`), not `undefined` and not silently shorter as in `Array.prototype.slice`.

### interview
When I hand out parts of a slice, I limit the capacity with the three-index form or I clone, so an append by the receiver can't write into the next part. Slicing out of range panics in Go, so the last, shorter part needs a bound check.

### task
`Pages(items, size)` cuts a list into pages of `size` items. It has two bugs:

1. it panics when the last page is shorter;
2. a caller who appends to page 1 overwrites the start of page 2.

Fix both. An empty list has no pages.

### hints
1. The end of a page is either the start plus the size, or the end of the list, whichever comes first. There is a built-in function for the smaller of two numbers.
2. Appending overwrites the neighbour because the page still has capacity behind its last item.
3. Either limit the capacity with a third number in the slice expression, or give each page a copy of its own.

## step count-words
title: "Maps: count, look up, sort"
kind: code
lang: go
check: lib
minutes: 8

### concept
A **map** is Go's `Map`, with one type for keys and one for values:

```go
stock := map[string]int{"tea": 3}
stock["pen"]++            // a missing key reads as the zero value, so this works
n, ok := stock["cup"]     // 0, false: ok tells "missing" from "zero"
delete(stock, "tea")
```

Four things to know:

- **Reading a missing key gives the zero value**, no error. Use the second result, `ok`, when missing and zero mean different things.
- **The order is random**, on purpose: ranging over the same map twice gives different orders. JavaScript keeps insertion order; Go doesn't. For a stable result, collect the keys and sort them.
- A **`nil` map can be read, but writing to it panics**. `var m map[string]int` is nil; make one with `make(map[string]int)` or `{}`.
- A map is a reference: a function that gets a map changes the caller's. And it is **not safe for goroutines** that write at the same time.

Packages `slices` and `maps` have the everyday helpers: `slices.Sort(s)`, `slices.SortFunc(s, cmp)`, `slices.Sorted(maps.Keys(m))`, `slices.Contains`. A comparison function returns a negative number, zero or a positive one, like in JavaScript; `cmp.Compare(a, b)` makes one, and `cmp.Or(x, y)` gives the first that isn't zero.

### interview
A Go map returns the zero value for a missing key, so I use the comma-ok form when that matters. Iteration order is deliberately random, so I sort keys for stable output. Writing to a nil map panics, and a map isn't safe for concurrent writes: I guard it with a mutex.

### task
Write `Top(tags []string, n int) []string`: the `n` most frequent tags, most frequent first. Tags that appear equally often come in alphabetical order. When there are fewer than `n` different tags, return all of them.

The starter's result changes from run to run.

### hints
1. First count: a map from tag to number. A missing key already reads as zero.
2. Then put the keys into a slice and sort that. The comparison looks at the counts first, larger before smaller, and at the names when the counts are equal.
3. At the end, cut the slice, but never past its length.
