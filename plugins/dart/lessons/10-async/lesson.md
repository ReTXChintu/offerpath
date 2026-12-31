---
id: async
title: "Futures, async/await and the event loop"
order: 10
minutes: 26
interviewWeight: 3
topics: [dart, async/await, futures, event loop, microtasks, flutter]
---

## concept
A `Future<T>` is Dart's `Promise<T>`: a value that arrives later, or an error. `async` and `await` work as in JavaScript. What interviewers ask about is the machine underneath, and it is the same idea as in JavaScript with different names.

## step event-loop-order
title: "Two queues: microtasks and events"
kind: predict
minutes: 5
answer: 2

### concept
Dart code runs in an **isolate**: one thread, with its own memory and one **event loop**. The loop has two queues:

| Queue | What goes in | JavaScript name |
|---|---|---|
| **microtask queue** | `scheduleMicrotask(f)`, `Future.microtask(f)`, the code after an `await`, `then` callbacks | microtasks |
| **event queue** | timers (`Timer`, `Future.delayed`), `Future(() => ...)`, I/O, taps, messages from other isolates | macrotasks |

The loop does this, forever:

1. Run the current synchronous code to its end. Nothing can interrupt it.
2. Run **every** microtask, including ones added while they run.
3. Take **one** event from the event queue and run it. Back to step 2.

Two constructors that look alike land in different queues:

- `Future(() => work())` puts `work` on the **event** queue (it is a zero-delay timer).
- `Future.microtask(() => work())` puts it on the **microtask** queue.

In Flutter, drawing a frame is an event too. A long synchronous loop, or microtasks that keep adding microtasks, block step 3, so the app can't draw: that is **jank**.

### interview
A Dart isolate has a single thread with an event loop and two queues. After the current synchronous code finishes, the loop drains the whole microtask queue, which holds await continuations and scheduleMicrotask callbacks, and only then takes one event from the event queue, such as a timer, I/O or a user gesture. So a microtask always runs before a zero-delay timer, and a long synchronous task or an endless chain of microtasks freezes the UI.

### task
What does this print, in order?

```dart
import 'dart:async';

void main() {
  print('A');
  Future(() => print('B'));
  scheduleMicrotask(() => print('C'));
  Future.microtask(() => print('D'));
  Future.delayed(Duration.zero, () => print('E'));
  print('F');
}
```

### choices
1. `A B C D E F`
2. `A F B E C D`
3. `A F C D B E`
4. `A C D F B E`

### why
`A` and `F` are synchronous. Then the microtask queue is emptied in order: `C`, `D`. Only then the event queue: `Future(...)` and `Future.delayed(Duration.zero, ...)` are both zero-delay timers, and they fire in the order they were created: `B`, `E`.

## step await-order
title: "Where await pauses"
kind: predict
minutes: 4
answer: 1

### concept
An `async` function runs **synchronously up to its first `await`**. There it pauses and hands a Future back to the caller. The rest of the function continues later, as a **microtask**, once the awaited value is ready.

```dart
Future<void> load() async {
  print('start');      // runs during the call itself
  await null;          // pause: the rest becomes a microtask
  print('after');      // runs after the caller's synchronous code
}
```

Even `await` on a plain value, or on a Future that is already complete, pauses until a later microtask. It never continues straight away.

Calling an async function without `await` starts it and moves on. That is sometimes what you want (fire and forget, marked with `unawaited(...)`), and often a bug: nothing waits for it, and nothing catches its error.

### interview
An async function runs synchronously until its first await, then returns a Future to its caller. The continuation is scheduled as a microtask when the awaited Future completes, so even awaiting a completed value yields to the caller first. If I call an async function without await, it still runs, but I lose its result and its errors, so I either await it or mark it unawaited on purpose.

### task
What does this print, in order?

```dart
import 'dart:async';

Future<void> load() async {
  print('1');
  await null;
  print('2');
}

void main() {
  print('3');
  load();
  Future(() => print('4'));
  print('5');
  scheduleMicrotask(() => print('6'));
}
```

### choices
1. `3 1 2 5 6 4`
2. `3 1 5 2 6 4`
3. `3 5 1 2 6 4`
4. `3 1 5 6 2 4`

### why
`3`, then `load()` prints `1` during the call and pauses at `await`, which queues its rest as the first microtask. `5` is synchronous. `scheduleMicrotask` queues the second microtask. Microtasks run in order: `2`, `6`. The event from `Future(...)` comes last: `4`.

## step schedule-order
title: "Choose the queue"
kind: code
lang: dart
check: lib
minutes: 4

### concept
You pick the queue with the function you call:

| You want | Use |
|---|---|
| now, during this call | call it |
| right after the current code, before any timer, I/O or frame | `scheduleMicrotask(f)` |
| later, after other waiting events had their turn | `Timer.run(f)`, which is `Timer(Duration.zero, f)`; or `Future(f)` when you want its result |

Microtasks are for "finish this small job before anything else happens". Events are for "let the app breathe first". Heavy work belongs in neither: it goes to another isolate (a later lesson).

`scheduleMicrotask` and `Timer` come from `dart:async`.

### interview
I use a microtask when something must happen right after the current synchronous code and before any other event, and a zero-duration timer or a plain Future when I want to yield to the event loop so that pending events, such as input and frames, are handled first.

### task
`plan(log)` must make these three calls:

1. `log('now')` **synchronously**, during the call;
2. `log('micro')` as a **microtask**;
3. `log('event')` as an **event** (a timer with no delay).

The starter has the right three calls in the wrong queues.

### hints
1. Only one of the three calls should happen during plan itself. Which call in the starter runs too late, and which runs too early?
2. A microtask is scheduled with scheduleMicrotask. A timer with no delay, or a plain Future with a function, goes to the event queue.

## step parallel
title: "One after another, or all at once"
kind: code
lang: dart
check: lib
minutes: 6

### concept
`await` in a loop runs the calls **one after another**: each waits for the one before it. For calls that don't depend on each other, start them all and wait once:

```dart
// sequential: 100 + 300 + 200 = 600 ms
for (final id in ids) {
  users.add(await fetchUser(id));
}

// parallel: 300 ms, the slowest one
final users = await Future.wait(ids.map(fetchUser));
```

`Future.wait` is `Promise.all`: the results come back **in the order of the input**, whatever order they finish in, and if one fails, the whole Future fails with that error.

For a fixed number of calls with **different types**, Dart 3 lets you wait on a record:

```dart
final (user, orders) = await (fetchUser(id), fetchOrders(id)).wait;
```

"Parallel" here means the **waiting** overlaps (network, disk). The Dart code itself still runs on one thread.

### interview
Awaiting inside a loop makes independent calls sequential, so the total time is the sum. I start the Futures first and await them together with Future.wait, which keeps the input order and fails fast when one fails, or with the wait getter on a record when the results have different types. This overlaps the waiting time only; the Dart code still runs on a single thread.

### task
`fetchAll(ids, fetch)` returns a map from each id to what `fetch(id)` gives.

The starter awaits each fetch before it starts the next. Make all fetches **start together**: three fetches that take 100, 300 and 200 ms must be finished after 300 ms. The map's keys must follow the order of `ids`, and when one fetch fails, the whole call fails with that error.

### hints
1. Look at where the await is in the starter: inside the loop, so the second fetch only starts when the first is done.
2. Call fetch for every id first, which gives a list of Futures, and await them all with one call. The results arrive in the order of the ids.
3. Build the map from the ids and the results at the same positions.

## step retry
title: "Async errors: retry with backoff"
kind: code
lang: dart
check: lib
minutes: 7

### concept
With `await`, a failed Future is an exception at that line, so `try` and `catch` work as usual:

```dart
try {
  final user = await fetchUser(id);
} on TimeoutException {
  ...
}
```

Three things to know:

- **`return await` inside `try`.** `return fetchUser(id);` hands the Future out before it fails, so this function's `catch` and `finally` don't see the error. Write `return await fetchUser(id);`.
- **A Future nobody awaits** that fails becomes an **unhandled async error**. In Flutter it ends up in `PlatformDispatcher.instance.onError`, far from the code that started it.
- **`future.timeout(duration)`** fails with a `TimeoutException` when the time is up. It does **not** stop the work: the request keeps running, you only stop waiting for it.

A retry with **exponential backoff** waits a little longer after each failure (200 ms, 400 ms, 800 ms), so a struggling server is not hit harder while it is down. Not every error deserves a retry: a timeout does, a "bad request" doesn't.

### interview
With await, async errors are caught by an ordinary try and catch, as long as I await inside the try: returning the Future directly skips my handlers. A Future that fails with nobody awaiting it is an unhandled async error. For flaky calls I retry with exponential backoff, a maximum number of attempts, and only for errors that can succeed on another try, such as timeouts, never for validation errors.

### task
Finish `retry(action, {attempts, delay, retryIf})`:

1. It calls `action()` and returns its value when that works.
2. When it fails, it waits `delay` and tries again. The wait **doubles** after each failure: with the default 200 ms, the tries happen at 0, 200 and 600 ms.
3. There are at most `attempts` calls in total (default 3). When the last one fails, `retry` fails **at once** with **that error**, without waiting again.
4. When `retryIf` is given and returns `false` for an error, `retry` fails with that error at once, with no more tries.

### hints
1. Keep the current wait in a variable that starts at delay and doubles after each failed try.
2. In the catch block, decide first whether to give up: this was the last allowed try, or retryIf says no. To fail with the same error and its stack, use rethrow.
3. Otherwise wait with a delayed Future, and let the loop call the action again.
