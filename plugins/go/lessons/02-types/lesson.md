---
id: types
title: Zero values, conversions and constants
order: 2
minutes: 15
interviewWeight: 2
topics: [go, golang, zero values, iota]
---

## step zero-values
title: There is no undefined
kind: predict
minutes: 6
answer: 1

### concept
In JavaScript a variable without a value is `undefined`. In Go every variable has a value from the start, the **zero value** of its type:

| Type | Zero value |
|---|---|
| `int`, `float64` | `0` |
| `string` | `""` |
| `bool` | `false` |
| a struct | every field at its zero value |
| a pointer, slice, map, channel, function, interface | `nil` |

Good Go types are useful at zero: an empty `sync.Mutex` is an unlocked lock, a `nil` slice can be appended to.

The price: **you can't tell "not given" from zero**. If `Retries int` is `0`, did the caller say "no retries", or say nothing? When that matters, use a pointer (`*int`, where `nil` means not given), or a second value that says whether it is there.

Numbers never convert by themselves. `int` and `float64` don't mix; you write `float64(n)`. Dividing two `int`s gives an `int`: `7 / 2` is `3`, not `3.5`. An `int` is 64 bits on today's computers and **wraps around** when it overflows; nothing is thrown.

### interview
Every Go variable starts at its type's zero value, so there is no undefined, and good types work at zero, like a mutex or a bytes.Buffer. The catch is that zero and "not set" look the same, so for optional input I use a pointer or an ok value. Numeric conversions are always explicit, and integer division truncates.

### task
What does this print?

```go
package main

import "fmt"

type Job struct {
	Title   string
	Retries int
	Done    bool
	Tags    []string
}

func main() {
	var j Job
	fmt.Println(j.Title == "", j.Retries, j.Tags == nil, len(j.Tags), 7/2)
}
```

### choices
1. `false undefined true 0 3.5`
2. `true 0 true 0 3`
3. `true 0 true 0 3.5`
4. It stops with a nil error at `len(j.Tags)`.

### why
Every field has its zero value: an empty string, `0`, and a `nil` slice. `len` of a `nil` slice is `0`, no error; ranging over it and appending to it work too. `7/2` has two integers, so the result is the integer `3`.

## step status-type
title: A type for a fixed set of values
kind: code
lang: go
check: lib
minutes: 9

### concept
Go has no `enum` and no union types like `'queued' | 'running'`. The usual replacement is a **named type** and a list of constants:

```go
type Weekday int

const (
	Sunday Weekday = iota // 0
	Monday                // 1
	Tuesday               // 2
)
```

`iota` counts the lines of a `const` block from 0. A line without a value repeats the expression above it.

`Weekday` is a type of its own: a function that takes a `Weekday` refuses an `int` variable. But it is **not a closed set**. `Weekday(42)` compiles, and so does passing the plain constant `42`. So code that switches on it needs a `default`.

Two habits:

- let **0 mean "unknown"**, or start at `iota + 1`. Otherwise a forgotten field silently means the first value;
- give the type a **`String()` method**. `fmt` calls it whenever it prints the value, like `toString()`.

```go
func (d Weekday) String() string { … }   // a method on Weekday
```

For values that go into JSON or a database, a string type (`type Status string`) is easier to read and safe against reordering.

### interview
Go has no enums. I define a named type with constants, often with iota, and a String method so it prints well. I keep the zero value for "unknown", because every forgotten field has it. The type isn't closed, any number can be converted to it, so I validate at the edges and always handle the default case.

### task
Write the type `Status` for a background job:

- the constants `Queued`, `Running` and `Finished`, all different, and **none of them the zero value**;
- a `String` method: `"queued"`, `"running"`, `"finished"`, and `"unknown"` for anything else, the zero value included;
- `Active(s Status) bool`: true for `Queued` and `Running` only.

### hints
1. The counter of a constant block starts at zero on its first line. You can use that line for something else, or add one.
2. A method is a function with a receiver in front of its name. For this small type, a plain value is fine as the receiver.
3. A switch in Go needs no break, one case can list several values, and the default case covers everything you didn't name.
