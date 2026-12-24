---
id: workers
title: CPU work: worker threads and scaling out
order: 5
minutes: 15
interviewWeight: 3
topics: [node, node.js, worker threads, cluster, cpu, scaling]
---

## step cpu-in-worker
title: Move CPU work to a worker thread
kind: code
lang: javascript
check: script
minutes: 6

### concept
A loop that takes 300 ms blocks the event loop for 300 ms: no request is answered, no timer fires. Making the function `async` does **not** help: an `async` function still runs its code on the same thread until the first `await`.

**Worker threads** (`node:worker_threads`) run JavaScript on **another thread**, with its own event loop and its own memory. The main thread stays free.

```js
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

if (!isMainThread) {
  // this part runs inside the worker
  parentPort.postMessage(slowWork(workerData));
}

export function inWorker(input) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: input });
    worker.once('message', resolve);    // the result
    worker.once('error', reject);       // the worker threw
  });
}
```

- `new Worker(file)` starts a thread that runs that file. Here it is **this same file**; `isMainThread` tells the two roles apart.
- Data goes in with `workerData` or `postMessage`, and comes back with `postMessage`. It is **copied** (structured clone), not shared (except `SharedArrayBuffer`).
- Starting a worker costs a few tens of ms and some memory. For many small jobs, keep a **pool** of workers instead of one per job (the `piscina` package does this).

### interview
CPU-heavy work blocks Node's event loop, and making it async doesn't help because it still runs on the main thread. I move it to a worker thread: the worker gets the input through workerData or postMessage, does the work on its own thread and posts the result back, while the main thread keeps serving requests. For many jobs I'd use a worker pool like piscina.

### task
`heavy(n)` is slow on purpose (about a third of a second for the check's `n`). `heavyAsync(n)` should give the same result **without blocking the main thread**: run `heavy` in a worker thread and resolve with its result. If the worker throws, reject.

The check runs a timer every 5 ms while `heavyAsync` works, and counts how many times it fired.

### hints
1. Making the function async is not enough: the loop still runs on the main thread. The work has to happen in a Worker.
2. Start a Worker on this same file with the number as its workerData. In the worker part (when it is not the main thread), compute heavy and post the result to the parent port. In the main part, resolve on the worker's message event and reject on its error event.

## step worker-timeout
title: Stop a worker that runs too long
kind: code
lang: javascript
check: script
minutes: 5

### concept
A worker can get stuck (a bad input, an endless loop). Unlike a promise, a worker **can** be stopped from outside: `worker.terminate()` ends its thread at once and returns a promise.

So a safe "run in a worker" function races the result against a timer:

- the result arrives first: clear the timer and resolve;
- the timer fires first: `terminate()` the worker and reject with a clear error;
- the worker throws: clear the timer and reject with its error.

Also listen for `'exit'`: if a worker exits with a non-zero code before sending a result, reject. Otherwise the promise would wait forever.

### interview
A stuck worker can be stopped with terminate, so I race the worker's result against a timeout: whichever comes first wins, I clear the timer, and on timeout I terminate the worker and reject. I also reject on the error event and on a non-zero exit without a result, so the caller's promise always settles.

### task
Write `runLimited(n, ms)`: run `heavy(n)` in a worker like before, but:

- resolve with the result if it arrives within `ms`;
- otherwise **terminate** the worker and reject with an `Error` whose message is **`Worker timed out after <ms> ms`**;
- if `heavy` throws (it throws a `RangeError` for a negative `n`), reject with that error's message.

### hints
1. Start from the previous step's worker code, and add a timer next to the message and error listeners.
2. Keep a settled flag or clear the timer in each path. In the timer's path, call terminate on the worker before rejecting with your own Error.

## step scale-out
title: Which fix for a CPU-heavy API?
kind: predict
minutes: 3
answer: 2

### concept
You have several ways to use more CPU:

| Tool | What it is | Good for |
|---|---|---|
| **worker threads** | more threads inside one process | CPU work inside one request, shared memory possible |
| **cluster** / PM2 cluster mode | several copies of the whole process sharing one port | using every CPU core for normal request handling |
| more containers behind a load balancer | the same idea across machines | scaling out; the usual way in Kubernetes or ECS |
| a **job queue** (BullMQ on Redis, SQS) | the API saves a job and answers at once; separate worker processes do it | slow work the user doesn't need to wait for: emails, reports, image processing |
| **libuv's thread pool** | 4 threads Node uses for `fs`, `dns.lookup`, `crypto.pbkdf2`, `zlib` | not for your own JavaScript |

A process is stateless if it keeps no user data in memory, so any copy can serve any request. That's what makes cluster and more containers work: sessions and caches go to Redis or the database.

### interview
To use more cores I run several Node processes behind a load balancer, with cluster, PM2 or more containers, which requires stateless processes. For heavy CPU inside a request I use worker threads. For slow work the user doesn't need to wait for, I put a job on a queue like BullMQ and let separate workers process it, so the API answers immediately. libuv's thread pool only runs Node's own I/O and crypto work, not my JavaScript.

### task
Users upload photos. For each one, the API spends about 2 seconds of CPU making thumbnails and running face matching, and the user does not need the result right away. During busy times, every other request becomes slow. What is the best fix?

### choices
1. Make the thumbnail function `async` so it doesn't block.
2. Set `UV_THREADPOOL_SIZE=64` so libuv has more threads.
3. Save a job to a queue and answer at once; separate worker processes make the thumbnails.
4. Use `process.nextTick` to run the work later.

### why
The work is long and the user doesn't wait for it, so a queue fits best: the API answers in milliseconds, and the workers scale on their own. `async` and `nextTick` still run the work on the same thread, and libuv's pool doesn't run your JavaScript.
