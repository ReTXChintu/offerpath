---
id: streams
title: "Streams"
order: 11
minutes: 18
interviewWeight: 3
topics: [dart, streams, async*, broadcast, streamcontroller, flutter]
---

## concept
A `Future` delivers one value. A **`Stream`** delivers many, over time: clicks, WebSocket messages, a file read in pieces, Firestore snapshots, the states of a Bloc. If you know RxJS observables or Node streams, this is the same family.

## step async-star
title: "async* generators, await for and cancelling"
kind: code
lang: dart
check: lib
minutes: 9

### concept
The shortest way to **make** a stream is a generator function marked `async*`. Each `yield` sends one value to the listener:

```dart
Stream<int> ticks(int count) async* {
  for (var i = 1; i <= count; i++) {
    await Future<void>.delayed(const Duration(seconds: 1));
    yield i;
  }
}                                // the end of the function closes the stream
```

Two ways to **read** one:

```dart
await for (final tick in ticks(3)) {     // in an async function: a loop that waits for each value
  print(tick);
}

final subscription = ticks(3).listen(    // a callback, and a handle to stop it
  (tick) => print(tick),
  onError: (Object error) => print(error),
  onDone: () => print('closed'),
);
await subscription.cancel();             // stop listening
```

Three facts that come up in interviews:

- **Lazy.** The body of an `async*` function does not start until someone listens.
- **Cancelling stops the generator.** After `cancel()`, the function ends at its next `yield` (its `finally` blocks run). In Flutter, cancel subscriptions in `dispose`, or the callback keeps running for a screen that is gone: a leak, and often a "setState called after dispose" error.
- **Operators** build new streams from old ones, as with arrays: `map`, `where`, `take`, `skip`, `distinct`, `expand`, `asyncMap` (map with an async function), and `transform` for a reusable `StreamTransformer`. `stream.first`, `toList()`, `fold` and `join` turn a stream into a Future.

### interview
A Stream is a sequence of asynchronous events. I create one with an async star generator that yields values, or with a StreamController, and I consume it with await for or with listen, which returns a subscription I can pause and cancel. Generators are lazy and stop at the next yield after a cancel. In Flutter I always cancel subscriptions in dispose to avoid leaks and callbacks on a dead widget.

### task
1. `countdown(from, {every})` is a stream that gives `from`, `from - 1`, down to `0`, and then closes.
   - The **first number comes at once** when someone listens; each next one comes `every` later (one second by default).
   - It closes **right after `0`**, with no extra wait.
2. `sumStream(numbers)` returns the sum of all numbers of a stream, once the stream has closed (`0` for an empty stream).

### hints
1. The starter never waits and never reaches zero. Inside an async star function you can await a delayed Future between two yields.
2. Wait between the numbers, not after the last one: zero is followed by the end of the function.
3. For sumStream, loop over the stream with await for and add each number to a total. The loop ends when the stream closes.

## step event-bus
title: "Broadcast streams: a typed event bus"
kind: code
lang: dart
check: lib
minutes: 9

### concept
There are two kinds of stream, and mixing them up gives the famous error.

| | Single-subscription | Broadcast |
|---|---|---|
| Listeners | **one**, ever | any number, coming and going |
| Events before anyone listens | **kept** until the listener arrives | **lost** |
| You get it from | `async*`, `StreamController()`, a file, an HTTP response | `StreamController.broadcast()`, `stream.asBroadcastStream()` |
| Good for | one piece of work read once, in order | events many parts of an app care about |

Listen twice to a single-subscription stream and Dart throws `Bad state: Stream has already been listened to.`

A **`StreamController`** is the manual way to make a stream: you `add` events on one side, and hand out `controller.stream` on the other.

```dart
final controller = StreamController<String>.broadcast();
controller.stream.listen((message) => print('A $message'));
controller.stream.listen((message) => print('B $message'));
controller.add('hello');       // both get it
await controller.close();      // both get onDone; adding after this throws a StateError
```

Events are delivered **asynchronously**: `add` returns first, and the listeners run in a later microtask.

To hand out only some events of a stream, filter and retype it: `stream.where((e) => e is T).cast<T>()`.

### interview
A single-subscription stream allows one listener and buffers events until it subscribes, which suits a file or an HTTP response. A broadcast stream allows many listeners but doesn't buffer, so a late listener misses earlier events. Listening twice to a single-subscription stream throws a StateError. For app-wide events I use a broadcast StreamController, expose only its stream, and close it when the owner is disposed.

### task
`EventBus` lets any part of an app fire events and any other part listen to **one type** of event. Fix it:

1. **Many listeners** must be able to listen at the same time (the starter allows one).
2. `on<T>()` gives only the events that **are a `T`**. `on<Object>()` gives all of them.
3. `fire(event)` after `dispose()` does **nothing** (the starter throws a `StateError`).

### hints
1. The controller in the starter is single-subscription. There is another constructor of the same class that allows many listeners.
2. A cast alone fails on the first event of another type. Filter the stream to the events that are a T first, then cast what is left.
3. A controller knows whether it has been closed. Check that before adding.
