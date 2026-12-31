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
