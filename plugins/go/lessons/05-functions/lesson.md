---
id: functions
title: Functions, several results, defer
order: 5
minutes: 15
interviewWeight: 2
topics: [go, golang, defer, closures]
---

## step defer-order
title: When defer runs
kind: predict
minutes: 6
answer: 3

### concept
A Go function can return **several values**, and the last one is often an error:

```go
func Divide(a, b int) (int, error) {
	if b == 0 {
		return 0, errors.New("division by zero")
	}
	return a / b, nil
}

q, err := Divide(7, 2)
q, _ := Divide(7, 2)   // _ throws a value away, on purpose
```

Functions are values, and closures work as in JavaScript: they keep the variable itself, not a copy. Since Go 1.22 each round of a `for` loop has its own variable, like `let`.

**`defer`** puts a call aside until the **surrounding function** returns. It is Go's `finally`:

```go
f, err := os.Open(name)
if err != nil {
	return err
}
defer f.Close()   // runs on every way out, also in a panic
```

Three rules:

1. Deferred calls run **last in, first out**.
2. The **arguments are evaluated at the `defer` line**, not when the call runs. A closure without arguments reads the variable later.
3. They run when the **function** ends, not the block or the round of a loop.

### interview
defer schedules a call for when the surrounding function returns, on every path, also during a panic. Deferred calls run in reverse order, and their arguments are evaluated right at the defer statement. I use it for Close, Unlock and cancel, directly after the resource was acquired. In a loop I move the body into its own function, because defer waits for the function, not for the iteration.

### task
What does this print?

```go
func main() {
	n := 1
	defer fmt.Println("a", n)
	defer func() { fmt.Println("b", n) }()
	n = 2
	fmt.Println("c", n)
}
```

### choices
1. `c 2`, `a 1`, `b 2`
2. `a 1`, `b 2`, `c 2`
3. `c 2`, `b 2`, `a 2`
4. `c 2`, `b 2`, `a 1`

### why
`c` prints first, because the deferred calls wait for the end of `main`. Then the last deferred one runs first: `b`. It is a closure, so it reads `n` now: 2. The call for `a` got its argument at the `defer` line, when `n` was still 1.

## step close-files
title: Close every file, also when it fails
kind: code
lang: go
check: lib
minutes: 9

### concept
Resources in Go are closed by hand: files, response bodies, database rows. The pattern is always *acquire, check the error, defer the close*, in three neighbouring lines.

In a loop, that pattern has a hole:

```go
for _, name := range names {
	f, err := open(name)
	if err != nil {
		return err
	}
	defer f.Close()   // runs when the whole function returns!
	…
}
```

With 5,000 names, 5,000 files are open at once, and the operating system refuses at some point: *too many open files*. The fix is a small function for **one** round. Its `defer` runs when that round is over:

```go
for _, name := range names {
	if err := importOne(name); err != nil {
		return err
	}
}
```

`if err := …; err != nil` declares `err` for the `if` only. You will see it everywhere.

Named results, `func f() (n int, err error)`, let a deferred function change what is returned. That is how the error of a `Close` after writing is not lost.

### interview
In a loop, defer piles up until the function returns, so I put the body into a helper function and defer there: each file is closed before the next is opened. For files I write to, I also check the error of Close, because the last bytes may only be written then.

### task
`TotalLines` adds up the lines of several files. It keeps all of them open until the end, and it closes nothing when `Lines` fails.

Make sure that every opened file is closed, on every path, **before the next one is opened**. On the first error return `0` and that error.

### hints
1. The deferred call waits for the end of the function it stands in. So which function should it stand in?
2. Move opening, counting and closing of one file into a helper that returns the number of lines and an error.
3. Inside the helper, the deferred close comes right after the check of the open's error. The loop only adds up, or returns early.
