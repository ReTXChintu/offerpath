---
id: errors
title: Errors are values
order: 8
minutes: 24
interviewWeight: 3
topics: [go, golang, error handling, panic, recover]
---

## step wrap
title: Add context, keep the cause
kind: code
lang: go
check: lib
minutes: 8

### concept
Go has no exceptions for ordinary failures. A function that can fail returns an `error` as its last value, and the caller decides right there:

```go
user, err := repo.Find(id)
if err != nil {
	return fmt.Errorf("load profile %d: %w", id, err)
}
```

`error` is an interface with one method, `Error() string`.

**`%w` wraps**: the new error has a longer message and still contains the old one. `%v` would only copy the text, and the cause would be lost. As an error travels up, each layer adds what *it* was doing: `load profile 7: query users: connection refused`. That chain replaces the stack trace.

Callers ask about the cause, not about the text:

```go
var ErrNotFound = errors.New("not found")   // a "sentinel" error, exported by the package

if errors.Is(err, ErrNotFound) { … }        // looks through all the wrapping
```

`err == ErrNotFound` breaks as soon as someone wraps the error. Comparing `err.Error()` breaks when someone improves the wording.

Two habits: handle an error **once** (either log it or return it, not both), and never ignore one silently.

### interview
Errors are values that I return and check at once. I wrap them with fmt.Errorf and %w, so each layer adds context and the cause can still be found with errors.Is or errors.As. I log an error only where I handle it, usually at the top. It is more typing than exceptions, but every failure path is visible in the code.

### task
`LoadProfile` hides what went wrong. Change it so that:

- the error says what was being done: `load profile 7: ` and then the store's error text;
- a caller can still find out with `errors.Is(err, ErrNotFound)` that the user doesn't exist, and the same for any other error of the store;
- `StatusFor(err)` gives `200` for `nil`, `404` when the user doesn't exist, and `500` for everything else.

### hints
1. There is a formatting verb that keeps the original error inside the new one.
2. Comparing with two equals signs sees only the outermost error. Package errors has a function that looks through the wrapping.
3. In StatusFor, a switch without a value reads well: each case is a condition.

## step error-type
title: An error that carries data
kind: code
lang: go
check: lib
minutes: 8

### concept
A sentinel answers "which error is it?". When the caller needs **details**, such as the field, the status or how long to wait, make a type:

```go
type RateLimitError struct{ RetryAfter time.Duration }

func (e *RateLimitError) Error() string {
	return fmt.Sprintf("rate limited, retry after %v", e.RetryAfter)
}
```

The caller gets it out of the chain with `errors.As`, which needs a pointer to a variable of the type it looks for:

```go
var limited *RateLimitError
if errors.As(err, &limited) {
	time.Sleep(limited.RetryAfter)
}
```

Since Go 1.26 there is a shorter form: `limited, ok := errors.AsType[*RateLimitError](err)`.

If your type wraps another error, give it an `Unwrap() error` method, so that `errors.Is` and `errors.As` can look further inside.

`errors.Join(err1, err2)` puts several errors into one: useful when you validate a whole form.

### interview
errors.Is compares with a known value, errors.As finds an error of a certain type and gives me its fields. I use a sentinel when the caller only needs to know which case it is, and a type when it needs data. If my type wraps a cause, I implement Unwrap so the chain stays searchable.

### task
`Call` runs a request against a flaky API.

1. Write the type **`APIError`** with the fields `Status int` and `Err error`. `Error()` gives `"api answered 503: "` and the text of `Err`; errors inside it can still be found with `errors.Is`.
2. Write **`Retryable(err error) bool`**: true when somewhere in the chain there is an `*APIError` with status 429 or 500 and above.

### hints
1. A pointer receiver on the error method means that the pointer type is the error. Create it with an ampersand.
2. For errors.Is to look inside your type, it needs a method with a fixed name that returns the inner error.
3. In Retryable, a comparison of types isn't enough, because the error may be wrapped. Declare a variable of the pointer type and let the errors package fill it.

## step recover
title: "Panic: only for bugs"
kind: code
lang: go
check: lib
minutes: 8

### concept
A **panic** is for things that should never happen: an index out of range, a write to a nil map, a nil pointer. It unwinds the goroutine's stack, runs the deferred calls, and then **ends the whole program**, all goroutines included. An uncaught exception in Node does the same.

`recover()` stops a panic. It works **only inside a deferred function**:

```go
defer func() {
	if r := recover(); r != nil {
		log.Printf("recovered: %v", r)
	}
}()
```

Don't use it as `try/catch`. It belongs at a few borders, so that one bad job or request doesn't take everything down. `net/http` does it for each request.

What many don't know: `recover` only catches panics of **its own goroutine**. If a handler starts `go doWork()` and `doWork` panics, no recover in the handler helps, and the server dies. Each goroutine needs its own.

To report the panic as an error, the deferred function sets a **named result**:

```go
func f() (err error) {
	defer func() { … err = … }()
```

### interview
Expected failures are errors; a panic is for programmer mistakes. A panic runs the deferred calls and then crashes the process. I recover only at boundaries, such as a worker or HTTP middleware, turn it into an error and log the stack. Recover works per goroutine, so a goroutine I start needs its own recover.

### task
A worker runs jobs that other people wrote. `RunAll` stops at the first job that panics, and takes the program with it.

- `Safe(job)` runs one job and returns its error. When the job panics, it returns an error whose text is `job panicked: ` and the value of the panic. When the panic's value **is an error**, `errors.Is` finds it.
- `RunAll(jobs)` runs all of them, whatever happens, and returns one error per job, in order (`nil` for a good one).

### hints
1. Recovering works only in a deferred function, and that function must stand before the call that may panic.
2. A deferred function can set the result if the result has a name.
3. The recovered value has the type any. Ask with a type assertion whether it is an error, and wrap it in that case; otherwise print it.
