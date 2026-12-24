---
id: event-loop
title: The event loop, nextTick and setImmediate
order: 1
minutes: 17
interviewWeight: 3
topics: [node, node.js, event loop, libuv, process.nextTick, setImmediate]
---

## step one-thread
title: How Node is fast with one thread
kind: read
minutes: 3

### concept
Your JavaScript in Node runs on **one thread**. So how can one Node process serve thousands of users at the same time?

Because most server work is **waiting**: for the database, for a file, for another API. Node does not wait. It hands slow I/O to the operating system and to **libuv** (the C library under Node), then goes on running other JavaScript. When the I/O is done, its callback (or the `await` after it) is put in a queue, and the **event loop** runs it when the thread is free.

- Network I/O uses the OS's own async APIs (epoll, kqueue, IOCP). No extra threads.
- Some work has no good async OS API: most `fs` calls, `dns.lookup`, `crypto.pbkdf2`, `zlib`. libuv runs those on a small **thread pool** (4 threads by default, `UV_THREADPOOL_SIZE` changes it).

The catch: **CPU-heavy JavaScript blocks everything**. A loop that takes 2 seconds (resizing an image, parsing a huge JSON, a slow regex) stops every other request for 2 seconds, because the one thread is busy. Fixes, later in this plugin: worker threads, more processes (`cluster`, PM2, more containers), or a job queue with separate workers.

### The phases of one loop turn
Each turn of the event loop goes through phases, in this order:

1. **timers**: `setTimeout` and `setInterval` callbacks whose time has come;
2. **pending callbacks**: a few system callbacks deferred from the last turn;
3. **poll**: wait for new I/O and run I/O callbacks (most of your callbacks run here);
4. **check**: `setImmediate` callbacks;
5. **close callbacks**: `'close'` events, like a socket that closed.

Between **every** callback, Node empties two queues first: the **`process.nextTick` queue**, then the **promise microtask queue** (`.then`, code after `await`, `queueMicrotask`).

### interview
Node runs JavaScript on one thread with an event loop. Slow I/O is handed to the operating system or libuv's thread pool, so the thread keeps serving other requests and the callback runs when the I/O finishes. That makes Node great for I/O-heavy work. CPU-heavy work blocks the loop for everyone, so I move it to worker threads, separate processes or a background queue.

## step predict-main
title: Predict: nextTick, promises, timers
kind: predict
minutes: 3
answer: 2

### concept
The order rules, from first to last:

1. All the **synchronous** code of the current callback (or the module) runs to the end.
2. The **`process.nextTick`** queue empties.
3. The **promise microtask** queue empties (`then`, `await` continuations, `queueMicrotask`).
4. Then the event loop moves on to the next phase: timers, poll, check (`setImmediate`)...

`process.nextTick` is Node only and runs **before** promise callbacks. Use it rarely: a nextTick that schedules another nextTick forever starves the loop, because I/O never gets a turn.

**One surprise: ES modules.** The body of an ES module (`.mjs`, or `"type": "module"`) is itself run from a promise job. So at the **top level of an ES module**, promise callbacks run **before** `process.nextTick` callbacks. Inside a normal callback (a timer, an I/O callback, a request handler) or in a CommonJS file, nextTick comes first again. The order below is for a CommonJS file.

**`setTimeout(fn, 0)` vs `setImmediate(fn)` in the main module:** the order is **not guaranteed**. It depends on how fast the process started (the timer needs 1 ms to be "due"). Inside an I/O callback it is guaranteed; that's the next step.

### interview
After the current synchronous code, Node empties the process.nextTick queue, then the promise microtask queue, and only then moves to the event loop phases: timers, poll for I/O, then check for setImmediate. nextTick runs even before promise callbacks, except at the top level of an ES module, where the module itself runs as a promise job. A recursive nextTick can starve I/O. setTimeout zero versus setImmediate from the main module has no fixed order.

### task
What does this print? (`main.cjs`, a CommonJS file.)

```js
console.log('A');
setTimeout(() => console.log('B'), 0);
Promise.resolve().then(() => console.log('C'));
process.nextTick(() => console.log('D'));
console.log('E');
```

### choices
1. `A E C D B`
2. `A B C D E`
3. `A E D C B`
4. `A D E C B`

### why
`A` and `E` are synchronous. Then the nextTick queue (`D`), then the promise microtasks (`C`). The timer `B` waits for the timers phase of the event loop. In an ES module the top level runs as a promise job, so there you would see `A E C D B`.

## step predict-io
title: Predict: inside an I/O callback
kind: predict
minutes: 3
answer: 1

### concept
Inside an **I/O callback** (for example the callback of `fs.readFile`), the loop is in the **poll** phase. The next phase is **check**, where `setImmediate` callbacks run. The timers phase comes only in the **next** turn of the loop.

So inside an I/O callback, `setImmediate` **always** runs before `setTimeout(fn, 0)`. This is the case where their order is guaranteed.

That is also the real meaning of `setImmediate`: "run this right after the I/O callbacks of this turn". The names are confusing: `process.nextTick` is more "immediate" than `setImmediate`. Node's own docs say they would swap the names if they could.

### interview
Inside an I/O callback, setImmediate always runs before a zero-millisecond setTimeout, because the check phase comes right after the poll phase, while timers wait for the next loop turn. nextTick and promise callbacks still run before both, right after the current callback.

### task
What does this print?

```js
import { readFile } from 'node:fs';

readFile(import.meta.filename, () => {
  setTimeout(() => console.log('timeout'), 0);
  setImmediate(() => console.log('immediate'));
  Promise.resolve().then(() => console.log('promise'));
  process.nextTick(() => console.log('tick'));
});
```

### choices
1. `tick promise timeout immediate`
2. `tick promise immediate timeout`
3. `promise tick immediate timeout`
4. It changes from run to run

### why
After the callback, the nextTick queue runs (`tick`), then the promise queue (`promise`). The loop is in the poll phase, so the check phase comes next (`immediate`), and the timer runs in the next turn (`timeout`).

## step run-soon
title: Run after I/O, before timers
kind: code
lang: javascript
check: script
minutes: 5

### concept
A common need: "run this callback **soon**, but **after** the current work and its promise callbacks, and **without** blocking I/O". Three tools, three behaviours:

| Tool | When it runs |
|---|---|
| `process.nextTick(fn)` | right after the current callback, **before** promise callbacks |
| `queueMicrotask(fn)` / `Promise.then` | right after the current callback, after nextTick |
| `setImmediate(fn)` | in the **check** phase, after I/O callbacks, before the next timers |
| `setTimeout(fn, 0)` | in the **timers** phase of the next loop turn (at least 1 ms later) |

`setImmediate` is the right tool to **break up long work** into pieces: between two pieces, I/O and other requests get their turn. nextTick and microtasks never let I/O in until their queue is empty.

### interview
To defer work I pick the queue on purpose: process.nextTick and microtasks run before the loop continues, so they're for finishing the current operation; setImmediate runs after the I/O of the current turn, so it's how I yield in long jobs without starving I/O; setTimeout zero waits for the next timers phase.

### task
`runSoon(fn)` should run `fn` in the **check phase**: after the current callback **and** its promise callbacks, but before a `setTimeout(…, 0)` that was scheduled in the same I/O callback.

The check calls it inside an `fs.readFile` callback, together with a promise and a zero timer, and expects the order **promise, soon, timer**.

### hints
1. Look at the table: which tool runs after promise callbacks but before the next timers phase?
2. The current version uses a timer, so it waits for the next loop turn. Swap it for the tool that runs in the check phase.
