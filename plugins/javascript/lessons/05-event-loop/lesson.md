---
id: event-loop
title: The event loop
order: 5
minutes: 15
interviewWeight: 3
topics: [javascript, event loop, microtasks, macrotasks, async/await]
---

## step order-of-logs
title: Sync, microtasks, macrotasks
kind: predict
minutes: 4
answer: 2

### concept
JavaScript runs your code on **one thread**. Work that finishes later waits in queues. The **event loop** decides what runs next:

1. Run the current synchronous code until the call stack is empty.
2. Run **all microtasks**, including new ones added while they run: promise callbacks (`.then`, `.catch`, `.finally`), the code after an `await`, and `queueMicrotask`.
3. Run **one macrotask** (also called a task): a `setTimeout` or `setInterval` callback, an I/O callback, a UI event. Then go back to step 2.

So promise callbacks always run **before** timers, even `setTimeout(fn, 0)`. A `0` delay means "as soon as possible after the current work and all microtasks", not "now".

(In Node, `process.nextTick` callbacks run even before promise microtasks, and `setImmediate` runs after I/O. The Node.js plugin covers that.)

### interview
JavaScript is single-threaded with an event loop. After the synchronous code finishes, the engine drains the whole microtask queue, meaning promise callbacks, await continuations and queueMicrotask, and only then runs the next macrotask such as a setTimeout callback. That's why a resolved promise's then runs before a zero-delay timeout.

### task
What does this print, in order?

```js
console.log('A');
setTimeout(() => console.log('B'), 0);
Promise.resolve().then(() => console.log('C'));
queueMicrotask(() => console.log('D'));
console.log('E');
```

### choices
1. `A B C D E`
2. `A E B C D`
3. `A E C D B`
4. `A C D E B`

### why
`A` and `E` are synchronous. Then all microtasks run in the order they were queued: `C`, then `D`. Only then the timer's macrotask: `B`.

## step await-order
title: Where await pauses
kind: predict
minutes: 4
answer: 1

### concept
An `async` function runs **synchronously** until its first `await`. At the `await`, the function pauses and returns a promise to its caller. The rest of the function (the code after `await`) is queued as a **microtask** once the awaited value is ready.

```js
async function load() {
  console.log('start');     // runs at once, during the call
  await null;               // pause: the rest becomes a microtask
  console.log('after');     // runs after the current sync code ends
}
```

Even `await` on a value that is not a promise (or an already resolved promise) pauses until the next microtask turn. It never continues synchronously.

### interview
An async function runs synchronously up to its first await. The await suspends the function and the continuation is scheduled as a microtask, so even awaiting an already resolved value lets the caller's synchronous code finish first. Errors inside become a rejected promise.

### task
What does this print, in order?

```js
async function run() {
  console.log('1');
  await null;
  console.log('2');
}
console.log('3');
run();
setTimeout(() => console.log('4'), 0);
console.log('5');
Promise.resolve().then(() => console.log('6'));
```

### choices
1. `3 1 2 5 6 4`
2. `3 1 5 2 6 4`
3. `3 5 1 2 6 4`
4. `3 1 5 6 2 4`

### why
`3`, then `run()` prints `1` synchronously and pauses at `await`, queueing its rest as the first microtask. `5` is synchronous. The `.then` callback is the second microtask. Microtasks run in order: `2`, `6`. The timer comes last: `4`.

## step schedule-order
title: Schedule work as a microtask or a macrotask
kind: code
lang: javascript
check: script
minutes: 3

### concept
You choose the queue:

| You want | Use |
|---|---|
| right after the current code, before anything else (rendering, timers, I/O) | a microtask: `queueMicrotask(fn)` or `Promise.resolve().then(fn)` |
| later, after the browser or Node has had a chance to do other work | a macrotask: `setTimeout(fn, 0)` (in Node also `setImmediate`) |

Microtasks are for "finish this job first" (for example, batching several state changes into one update). Macrotasks are for "let other things happen first".

### interview
I use a microtask when the work must happen right after the current code but before anything else, for example to batch updates, and a macrotask like setTimeout when I want to give the event loop a chance to handle other work first.

### task
`plan(log)` must make these calls, in this order, **without** changing which of them is synchronous:

1. `log('now')` synchronously, during the call;
2. `log('micro')` as a **microtask**;
3. `log('macro')` as a **macrotask** (a timer).

The starter has the right calls in the wrong queues.

### hints
1. Only the first call should happen during plan itself. Which call in the starter runs too early, and which runs too late?
2. queueMicrotask runs before any timer; setTimeout with zero runs after all microtasks.

## step yield-to-timers
title: Don't starve the event loop
kind: code
lang: javascript
check: script
minutes: 6

### concept
Microtasks run **until the queue is empty**. If a microtask keeps queueing more microtasks, timers, I/O and (in a browser) rendering never get a turn. This is called **starving** the event loop. A long synchronous loop does the same: nothing else can run until it ends.

So when you process a big array without blocking, you must split it into chunks **and** yield with a **macrotask** between them:

- `await Promise.resolve()` between chunks only waits for the microtask queue. Timers still can't run. The page still freezes.
- `await new Promise((r) => setTimeout(r, 0))` puts the next chunk behind other waiting tasks, so they run in between.

(In real apps, CPU-heavy work goes to a Web Worker in the browser, or a worker thread or a job queue in Node.)

### interview
A long loop or an endless chain of microtasks blocks the event loop, because microtasks are drained completely before any timer, I/O or render. To keep the app responsive I split big work into chunks and yield with a macrotask such as setTimeout between them, or I move CPU-heavy work to a worker.

### task
`processInChunks(items, handle, size)` calls `handle(item)` for every item, `size` items at a time, and returns a promise that resolves when all are done.

Between chunks it must **let other tasks run**. The checks start a timer just before calling it: that timer must get a turn before the last chunk is processed. Right now it only fires at the very end. Keep the items in order.

### hints
1. Look at what the starter awaits between chunks. Which queue does that wait in?
2. Wait for a promise that a zero-delay timer resolves. That puts the next chunk behind the waiting timer.
