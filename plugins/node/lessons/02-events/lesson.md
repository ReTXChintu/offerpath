---
id: events
title: EventEmitter
order: 2
minutes: 15
interviewWeight: 2
topics: [node, node.js, eventemitter, events]
---

## step emitter-class
title: Your own EventEmitter class
kind: code
lang: javascript
check: script
minutes: 5

### concept
Much of Node is built on **`EventEmitter`** (from `node:events`): HTTP servers, streams, sockets, child processes. An emitter keeps a list of listeners per event name:

- `emitter.on('name', fn)` adds a listener; `emitter.once('name', fn)` adds one that runs one time only;
- `emitter.emit('name', ...args)` calls every listener of that event **synchronously**, in the order they were added, and returns `true` if there was at least one;
- `emitter.off('name', fn)` (same as `removeListener`) removes one.

You usually **extend** it: `class Upload extends EventEmitter { … }` and call `this.emit(...)` inside.

**The `'error'` event is special.** If you emit `'error'` and **nobody listens** for it, Node **throws** the error, and an uncaught error crashes the process. So:

- report failures with `this.emit('error', err)` (an `Error` object), not with `throw` inside async work;
- whoever uses an emitter must add an `'error'` listener.

### interview
EventEmitter is Node's observer pattern: on adds a listener, once adds a one-time listener, emit calls the listeners synchronously in order. Streams, servers and sockets all extend it. The error event is special: emitting error with no listener throws and can crash the process, so I always attach an error listener and report failures by emitting an Error.

### task
Finish `class Download extends EventEmitter`. `start(chunks)` gets a list of chunk sizes in bytes, for example `[10, 30, 60]`, and for each chunk:

- emits `'progress'` with the **percent done so far**, rounded down: `10`, `40`, `100`;
- at the end emits `'done'` with the total bytes (`100`).

If a chunk is `null`, it emits **`'error'`** with an `Error` whose message is **`Chunk N is missing`** (N = its index, from 0) and stops: no more progress, no `'done'`.

### hints
1. Work out the total first, then keep a running sum: the percent is the running sum divided by the total, times 100, rounded down.
2. For a missing chunk, don't throw: emit the error event with a new Error and return from start, so nothing else is emitted.

## step ready-later
title: Emitting in the constructor: the nextTick fix
kind: code
lang: javascript
check: script
minutes: 4

### concept
A classic bug:

```js
class Connection extends EventEmitter {
  constructor() {
    super();
    this.emit('ready');      // runs now, inside `new`
  }
}
const c = new Connection();
c.on('ready', () => console.log('ready!'));   // too late: never prints
```

`emit` is synchronous. The event fires inside the constructor, before the caller had any chance to add a listener.

The fix is to emit **a little later**, after the current code has finished, but as soon as possible: `process.nextTick(() => this.emit('ready'))`. The caller's `c.on(...)` line runs first, then the nextTick queue, so the listener is there in time. This is exactly the use case Node's docs give for `process.nextTick`: let the user attach handlers before an event fires.

### interview
emit is synchronous, so emitting inside a constructor fires before anyone can listen. I defer it with process.nextTick: the caller's code adds its listeners first, and the event still fires before any I/O or timers. Node's own APIs use the same trick so callbacks are always async and consistent.

### task
The check creates the connection inside a callback, as real app code does. `new Connection()` should emit `'ready'` once, **after** the caller had a chance to add listeners, and **before** promise callbacks the caller schedules right after `new`.

### hints
1. The listener is added on the line after new. When does the constructor's emit run compared with that line?
2. Wrap the emit in a function and hand it to the Node queue that runs right after the current code, before promise callbacks.

## step clean-listeners
title: Removing listeners: no leaks
kind: code
lang: javascript
check: script
minutes: 6

### concept
A listener keeps its function (and everything that function closes over) alive as long as the emitter lives. Add a listener on every request and never remove it, and you have a **memory leak**. Node warns when one event has more than 10 listeners: `MaxListenersExceededWarning: Possible EventEmitter memory leak detected`. The fix is almost never `setMaxListeners`; it is removing listeners you no longer need.

Two common shapes:

- **Return an unsubscribe function**, like React's effect cleanup: `const off = subscribe(…); … off();`
- **Wait for one event as a promise**: `await once(emitter, 'ready')` from `node:events`. It removes its listeners when it settles, and it **rejects** if the emitter emits `'error'` first. It also takes `{ signal }`, so `AbortSignal.timeout(ms)` can stop the wait.

When you write the timeout yourself, clean up **both** ways: on the event, clear the timer; on the timeout, remove the listener.

### interview
Every listener keeps its closure alive, so long-lived emitters need cleanup. I return an unsubscribe function or use events.once, which resolves on the first event, rejects on an error event and removes its listeners either way. With a timeout I always clear the timer and remove the listener, whichever happens first.

### task
Write two functions:

1. `subscribe(emitter, event, fn)` adds `fn` and returns a function that removes it.
2. `waitFor(emitter, event, ms)` returns a promise that:
   - resolves with the event's **first argument** when it fires;
   - rejects with an `Error` whose message is **`Timed out waiting for "<event>"`** after `ms`;
   - rejects with the error if the emitter emits `'error'` first;
   - in every case leaves **no listener and no timer** behind.

### hints
1. For subscribe, add the listener and return a small arrow function that removes the same function from the same event.
2. For waitFor, the once helper from the events module already handles the first argument array, the error event and the cleanup. Combine it with an abort signal that times out, and turn its abort error into your own message.
3. If you write it by hand: keep a cleanup function that removes both listeners and clears the timer, and call it in every path.
