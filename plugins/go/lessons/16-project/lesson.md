---
id: project
title: "Project: a thumbnail service"
order: 16
minutes: 60
interviewWeight: 3
topics: [go, golang, worker pool, graceful shutdown, context, net/http]
---

## concept
You build the core of a service that makes pictures smaller. A request comes in over HTTP and is answered at once with an id; a pool of workers does the heavy part; the client asks for the status later.

It is the classic Go service: a **bounded** queue, a **time limit** per job, a clean HTTP edge, and a **shutdown** that loses nothing. The resizing itself is a function that the checks pass in, so this is about the parts around it.

## step pool
title: A pool with a full queue and a time limit
kind: code
lang: go
check: lib
minutes: 16

### concept
In a web service the queue must have an end. An endless queue only hides the overload: memory grows, and every job waits longer until nobody wants its result any more. It is better to say **"busy, try later"** at once. The client can wait and try again, and the load balancer can ask another instance.

A buffered channel is such a queue, and `select` with `default` is the "at once":

```go
select {
case p.jobs <- job:
	return nil
default:
	return ErrBusy      // no place free, and we don't wait
}
```

**Each job needs a limit of its own.** One picture that takes for ever would otherwise block a worker for ever, and with enough of them the service stands still, with an idle processor.

**Mind who writes the status, and when.** Submitting puts the job into the channel and notes "queued". A fast worker may take it out before the note is written, and set "running". If the late "queued" then overwrites that, the status is wrong for good. Do both under one lock.

### interview
My queue is a buffered channel with a fixed size, and Submit is a non-blocking send that returns a busy error when it's full; the API turns that into a 503 with Retry-After. That is back pressure: overload is visible at the edge, not in growing memory. Every job runs with a context timeout, so a stuck one can't take a worker out of service.

### task
Finish the `Pool`:

- `NewPool` starts `workers` goroutines. At most `queue` jobs wait for a free worker.
- `Submit` never blocks: it queues the job, or returns `ErrBusy`. A refused job has no status.
- A job gets a context that ends after `limit`.
- `Status(id)` is `"queued"`, `"running"`, `"done"`, or `"failed"` when `resize` returned an error; `""` for an unknown id.
- `Close` lets all accepted jobs finish, and returns when the workers are gone.

### hints
1. The queue is a channel whose buffer has the size that is asked for. The workers range over it; closing it tells them to go home.
2. The status map is used by several goroutines, so it needs a mutex. Take care that "queued" can't be written after "running".
3. For each job derive a context with a timeout, and release it when this job is over, not when the worker ends: a small method per job helps.

## step close
title: Stop without losing work
kind: code
lang: go
check: lib
minutes: 14

### concept
When you deploy, the old process gets **SIGTERM** and, usually after 10 to 30 seconds, SIGKILL. What it has accepted by then should be finished or honestly marked as failed.

The order inside the pool:

1. accept nothing new: `Submit` returns `ErrClosed`;
2. let the workers empty the queue;
3. when the time is up, **cancel** what still runs, wait for it to end, and say so.

Two traps:

**Sending on a closed channel panics.** `Submit` may run in another goroutine at the very moment you close the channel. A flag alone doesn't help, because the check and the send are two steps. The flag, the send and the close have to share **one lock**.

**`wg.Wait()` can't be put into a `select`.** It has no channel. So you make one:

```go
done := make(chan struct{})
go func() {
	wg.Wait()
	close(done)
}()
```

For step 3, all jobs need a **common parent context**. The timeout of each job is a child of it. One cancel then ends all of them.

### interview
On SIGTERM I stop accepting, drain the queue with a deadline, and then cancel the rest through a parent context. The subtle part is that Submit can race with closing the channel, so both happen under one mutex with a closed flag. Jobs that must survive a kill don't belong only in memory: then I'd use a durable queue and make the jobs idempotent.

### task
The pool works; `Close` waits for ever when a job hangs, and a late `Submit` panics. Change it:

- `Close(ctx)` stops accepting: from then on `Submit` returns `ErrClosed`;
- accepted jobs, also the waiting ones, still finish. Then `Close` returns `nil`;
- when `ctx` ends first, the running jobs are **cancelled**, and nothing that waits is resized any more. All of them end as `"failed"`, and `Close` returns `ctx.Err()` once the workers are gone;
- a second `Close` does no harm.

### hints
1. Keep a closed flag next to the status map. Submit looks at it and sends under the same lock that Close uses to set it and to close the channel.
2. The contexts of all jobs should have one parent, which belongs to the pool and which Close can cancel.
3. Turn the waiting for the workers into a channel, and wait for that or for the caller's context. After cancelling, wait for the workers once more.

## step service
title: The HTTP edge, and a clean exit
kind: code
lang: go
check: lib
minutes: 16

### concept
**Accepted is not done.** `202 Accepted` with an id and a `Location` is the honest answer for work that happens later. A full queue is `503 Service Unavailable` with `Retry-After`, so a good client knows when to come back.

**Stopping a server** has a method, `srv.Shutdown(ctx)`: it stops accepting, waits for the requests that are running, and returns. Three things go wrong in almost every first version:

1. `srv.Serve` returns **at once** (with `http.ErrServerClosed`) when `Shutdown` *starts*. If `main` returns then, the running requests die. You have to wait for `Shutdown`, not for `Serve`.
2. The context that told you to stop is **already over**. Used for `Shutdown`, it cancels it immediately. The grace period needs a fresh context.
3. The **order**: first the server, then the pool. The other way round, requests that are still running get "closed" errors.

In `main` the signal becomes a context:

```go
ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
defer stop()
```

In Node you did the same by hand: `process.on('SIGTERM')`, `server.close()`, then the queue and the database pool.

### interview
signal.NotifyContext gives me a context that ends on SIGTERM. Then I call Shutdown with a fresh context that has the grace period, which lets running requests finish, and after that I drain the worker pool and close the database. I wait for Shutdown to return, because Serve comes back immediately. In Kubernetes the grace period must be shorter than terminationGracePeriodSeconds.

### task
**`NewHandler(q, newID)`**

- `POST /thumbnails` with `{"url": "…", "width": 200}`: submits a job with a new id → **202**, header `Location: /thumbnails/<id>`, body `{"id": "<id>"}`. A body that isn't JSON → **400**. An empty url, or a width not between 1 and 2000 → **422**. `ErrBusy` → **503** with `Retry-After: 5`.
- `GET /thumbnails/{id}` → **200** with `{"id": "…", "status": "…"}`, or **404** for an unknown id.

**`Run(ctx, ln, h, q, grace)`** serves on the listener until `ctx` is over. Then it lets running requests finish, and closes the queue after that. Both together get at most `grace`. It returns `nil` when all went well, and an error when the time wasn't enough.

### hints
1. For the handler, everything is in the HTTP lesson. The queue's errors are told apart with the errors package.
2. Serving blocks, so it runs in a goroutine, and the function itself waits for the context, or for a server that could not start.
3. Make the context for the grace period from a new background context. Use the same one for the server and then for the queue, and join the two errors.

## step pool-tests
title: Test the pool on a virtual clock
kind: code
lang: go
check: lib
minutes: 14

### concept
How do you test "a job is cancelled after 30 seconds"? With a real clock the test takes 30 seconds, or it uses 30 milliseconds and fails now and then on a busy CI machine.

**`testing/synctest`** solves it. The test runs in a *bubble* with a clock of its own:

```go
func TestLimit(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		p := NewPool(1, 1, 30*time.Second, neverEnds)
		p.Submit(Job{ID: "a"})
		time.Sleep(31 * time.Second)       // takes no time at all
		…
	})
}
```

- The clock moves only when **every** goroutine of the bubble is waiting, and then it jumps to the next timer. So the result is the same every time.
- `synctest.Wait()` waits until all other goroutines are blocked. Use it before you look at something that another goroutine does.
- All goroutines must end before the test does, or it fails. It finds your leaks. So close the pool in every test.

It is what `vi.useFakeTimers()` is in Vitest, for goroutines too. Real network connections and mutexes don't count as waiting; channels, timers and WaitGroups do.

### interview
I avoid sleeping in tests, because it makes them slow or flaky. Since Go 1.25 testing/synctest runs a test in a bubble with a fake clock that advances when all goroutines are blocked, so I can test a 30 second timeout exactly and instantly. Where that doesn't fit, I inject the clock or wait on channels, never on a guessed duration.

### task
The pool in `pool.go` is finished. Write its tests in `pool_test.go`, as one or several functions. They must pass, and catch these five mistakes, which the checks plant one at a time:

1. the time limit of a job is ignored;
2. a full queue makes `Submit` wait instead of returning `ErrBusy`;
3. a job whose resize returns an error counts as done;
4. only one worker runs, however many you ask for;
5. `Close` doesn't wait for the jobs.

### hints
1. The resize function is yours: one that sleeps for a second, one that waits for its context, one that fails. Choose what makes a mistake visible.
2. For the full queue, let one job run first and wait until the worker has really taken it. Then fill the queue and submit one more.
3. For the workers, measure on the virtual clock how long several jobs take together. After closing, every job must have its final status.
