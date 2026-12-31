---
id: throughput
title: Concurrency, limits, stalled jobs
order: 12
minutes: 24
interviewWeight: 3
topics: [bullmq, concurrency, rate limiting, priorities, stalled jobs, event loop]
---

## step pace
title: Five at a time, urgent ones first
kind: code
lang: javascript
check: script
minutes: 10

### concept
A worker does **one** job at a time unless you set `concurrency`. For jobs that mostly **wait** (HTTP calls, database, S3) one Node process can easily do 50 side by side. For jobs that **compute**, more concurrency doesn't help: there is one thread. Start more processes, or give BullMQ a *file* with the handler, which then runs in processes of its own (a sandboxed processor).

`concurrency` counts **per worker**: 3 workers with 5 each make 15 at once.

`limiter: { max: 20, duration: 1000 }` lets at most 20 jobs **start** per second, for **all** workers of the queue together. That is for a partner's API with a limit. The rest simply waits; no attempt is used up. It is a fixed window (lesson 6), so around its edge there can be more.

**Priorities**: `priority: 1` is the most urgent, larger numbers come later. Jobs **without** a priority come before all jobs that have one. So if you want some jobs to come first, give the *others* a number. A priority doesn't stop a job that is running, and a steady flow of urgent jobs can starve the rest. If that matters, use two queues with their own workers.

### interview
Concurrency is per worker and helps when jobs wait for I/O; CPU work needs more processes, because Node has one thread. The limiter holds for the whole queue, which fits a partner's rate limit. For priorities I remember that jobs without one go first, and that urgent jobs can starve the others, so for really different work I use separate queues.

### task
Thumbnails are made by a partner's API. The queue is `thumbnails`.

- `addImage(queue, imageId, { urgent })` adds a job `make` with `{ imageId }`. When jobs wait, the **urgent** ones start before all normal ones.
- `startThumbnailWorker(connection, makeThumbnail)` starts a worker that calls `await makeThumbnail(imageId)`: **5** jobs at a time, and not more than **20** started per second in the whole queue.

### hints
1. How many at a time and how many per second are both options of the worker.
2. Which jobs come first: those without a priority, or those with one? Give the number to the right group.

## step blocked-loop
title: The job that ran twice
kind: code
lang: javascript
check: script
minutes: 14

### concept
While a worker works on a job, it holds a **lock** on it in Redis, for 30 seconds (`lockDuration`), and renews it every 15. If the worker dies, the lock runs out. Another worker notices that (it looks every 30 seconds), and the job is **stalled**: it goes back to `waiting` and is done again. After `maxStalledCount` times (1 by default) it goes to `failed`.

That is how a crash is repaired, and it is good. But look at how the renewing works: with a **timer** in the same Node process. If your handler blocks the event loop with a long calculation, the timer can't run. The worker is alive and busy, its lock runs out, and a second worker starts **the same job**. Work is done twice, and the first worker fails in the end with "Missing lock".

What helps:

- cut long calculations into pieces and let the event loop **breathe** between them;
- put them into a worker thread or a sandboxed processor, so the main thread stays free;
- set `lockDuration` higher if a single piece takes long. Then a real crash is also noticed later.

A long `await` is no problem: while you wait, the timers run.

### interview
A worker holds a lock per job and renews it with a timer. If the process crashes, the lock expires and another worker picks up the stalled job. The catch is CPU-heavy work: it blocks the event loop, the renewal doesn't run, and a healthy job gets done twice. I split the work or move it to a thread or a sandboxed processor, and I keep handlers idempotent, because a stall can always happen.

### task
`resize(image)` is a calculation that blocks the thread for about 50 ms. `resizeAlbum(job, resize)` calls it for each of `job.data.images`, saves the progress, and returns how many images it made.

The checks run it in a worker process with a short lock (`lockDuration` 300 ms), next to a second worker that looks for stalled jobs. An album of 20 images takes a second. Right now the second worker thinks the first is dead.

Change `resizeAlbum` so that each image is made **once**. The options of the workers stay as they are, and `resize` can't be changed.

(`job.updateProgress` is only sent off here, not awaited: that alone gives the event loop nothing.)

### hints
1. The calculation can't be made shorter, but there are many of them. What does the event loop get to do between two images?
2. Waiting for a promise that is ready already doesn't help: that never leaves the queue of microtasks. You need something that lets timers and the network have their turn.
3. Node has a promise version of the timer functions. One of them waits exactly until the next round of the loop.
