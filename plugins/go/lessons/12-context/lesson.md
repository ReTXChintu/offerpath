---
id: context
title: "Context: deadlines and cancelling"
order: 12
minutes: 20
interviewWeight: 3
topics: [go, golang, context, timeouts, cancellation]
---

## step poll
title: Stop when the caller gives up
kind: code
lang: go
check: lib
minutes: 9

### concept
A **`context.Context`** carries three things down a chain of calls: a cancel signal, a deadline, and a few values that belong to the request. It is Node's `AbortSignal`, but the whole standard library takes part: HTTP servers and clients, database drivers, `exec`.

```go
ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
defer cancel()                       // always: it frees the timer

rows, err := db.QueryContext(ctx, …) // stops when ctx is over
```

- `ctx.Done()` is a channel that is closed when the context is over: use it in a `select`.
- `ctx.Err()` says why: `context.Canceled` or `context.DeadlineExceeded`.
- A child context ends when its parent ends. The other way round, nothing happens.

By convention it is the **first parameter**, called `ctx`. It is passed along, not stored in a struct.

**Cancelling is a request, not a kill.** Nobody can stop a goroutine from outside. A function that never looks at `ctx` runs to its end. Long loops check `ctx.Err()` now and then; waiting code puts `ctx.Done()` into its `select`.

For that reason, `time.Sleep` is wrong in code with a context: it can't be interrupted. Use a timer or a `time.Ticker` in a `select`:

```go
select {
case <-ctx.Done():
	return ctx.Err()
case <-time.After(delay):
}
```

### interview
A context carries cancellation, a deadline and request-scoped values through the call chain, as the first parameter. In an HTTP handler r.Context() is cancelled when the client disconnects, so passing it to the database stops useless work. Cancellation is cooperative: my code has to select on Done or check Err. I always defer cancel, otherwise the timer and the child context leak.

### task
`Poll` asks `check` again and again until a job is finished. When the user closes the page, it goes on for minutes.

Change it so that:

- it calls `check` at once, and then after every pause of `every`, until `check` says true (return `nil`) or returns an error (return that);
- when `ctx` is over, it returns `ctx.Err()` **without waiting for the end of the pause**;
- `check` gets the context, so that its own request can be cancelled too.

### hints
1. The pause is the problem: a sleep can't be interrupted. What can wait for two things at once?
2. One of the two things is the channel that the context closes; the other is a timer's channel.
3. Pass the context that you were given on to the check, not a new background one.

## step dashboard
title: One page, three calls, one deadline
kind: code
lang: go
check: lib
minutes: 11

### concept
A handler that calls several services needs three decisions:

1. **What is required, and what is a bonus?** Without the user there is no page. Without the news there is.
2. **How long may each part take?** A bonus gets a short limit of its own: `context.WithTimeout(ctx, 300*time.Millisecond)`. A child can only shorten the parent's deadline, never extend it.
3. **What happens to the rest when a required call fails?** Cancel it: nobody will read the answer.

```go
ctx, cancel := context.WithCancel(ctx)
defer cancel()      // returning early now stops everybody who got this ctx
```

This `defer` does the work: whichever way the function returns, the calls still running get the signal. It also prevents the leak from the last lessons, as long as nobody stays blocked on a channel. In `Promise.all`, the losing requests simply run on.

`golang.org/x/sync/errgroup` packs the pattern: `g, ctx := errgroup.WithContext(ctx)`, then `g.Go(…)`, then `g.Wait()` returns the first error and has cancelled the others. It isn't in the standard library, so here you write it yourself once.

Also: `context.WithValue` is for data about the request, such as a request id or a trace, not for parameters.

### interview
For a fan-out I derive a cancellable context, start the calls in goroutines and return on the first required failure; the deferred cancel stops the rest. Optional parts get their own shorter timeout, and I degrade the page instead of failing it. In real projects I use errgroup.WithContext for this.

### task
`Load` calls three services one after another, and fails when the news fails. Make it:

- call all three **at the same time**;
- return an error of `User` or `Orders` **as soon as it happens** (that error, not a "context canceled"), with a nil page, and cancel the calls still running;
- give `News` at most `newsLimit`. When it fails or is too slow, the page comes without news, and there is no error;
- end when the caller's context ends.

`go vet` must be happy too: it finds a cancel function that isn't called.

### hints
1. Make a child context that you can cancel, and defer its cancel function. All three calls get this context, or a child of it.
2. Let every goroutine report its result on one channel with room for all of them, and receive as many reports as there are calls.
3. The news goroutine makes its own shorter context, and reports "no error" in every case.
