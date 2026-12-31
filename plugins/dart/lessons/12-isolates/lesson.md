---
id: isolates
title: "Isolates: real parallel work"
order: 12
minutes: 12
interviewWeight: 3
topics: [dart, isolates, concurrency, compute, flutter, performance]
---

## step isolate-memory
title: "Each isolate has its own memory"
kind: predict
minutes: 5
answer: 2

### concept
`async` and `await` do **not** make code run in parallel. They only let one thread do other things while it **waits**. A loop that computes for 300 ms blocks that thread for 300 ms, `async` or not, and in Flutter the app drops about 18 frames.

For real parallel work Dart has **isolates**. An isolate is a worker with:

- its **own thread** and its own event loop;
- its **own memory**. Isolates share nothing: no shared variables, so no locks and no data races.

They talk by **sending messages**, which are copied (like `postMessage` with Web Workers, or Node's worker threads). The easy way to use one:

```dart
import 'dart:isolate';

final count = await Isolate.run(() => countPrimes(5000000));
```

`Isolate.run` starts a new isolate, runs the function there, sends the result back and ends the isolate. Flutter's `compute(fn, argument)` is the same idea and also works on the web, where there are no isolates (it runs on the main thread there).

"Own memory" has a consequence that surprises people: a **top-level or static variable** is **separate in every isolate**. Each isolate starts with that variable at its initial value. What the function passed to `Isolate.run` captures from local variables is **copied** over.

### interview
Async code is concurrent but still single-threaded, so CPU-heavy work blocks the event loop and causes jank. Isolates give real parallelism: each has its own thread, event loop and memory heap, and they communicate only by passing messages, so there are no shared-memory races. For a one-off job I use Isolate.run, or compute in Flutter. Global variables are per isolate, so a change in one isolate is not visible in another.

### task
What does this print?

```dart
import 'dart:isolate';

int counter = 0;

Future<void> main() async {
  counter = 5;
  final seen = await Isolate.run(() {
    counter++;
    return counter;
  });
  print('$seen $counter');
}
```

### choices
1. `6 6`
2. `6 5`
3. `1 5`
4. `1 1`

### why
The new isolate has its own `counter`, which starts at its initial value `0`, not at the `5` that the main isolate set. It adds one and returns `1`. The main isolate's `counter` was never touched by the other isolate, so it is still `5`.

## step isolate-run
title: "Move heavy work off the main isolate"
kind: code
lang: dart
check: lib
minutes: 7

### concept
**When to use an isolate.** When the work is **CPU-bound** and takes longer than a frame can spare (a frame is about 16 ms at 60 fps):

- parsing or encoding a large JSON document;
- image resizing, compression, encryption, hashing;
- searching or sorting a large list, heavy computation.

**When not to.** For **waiting**: network calls, file reads and database queries are already asynchronous, and the main isolate is free while they run. An isolate adds nothing there.

**The costs.** Starting an isolate takes a moment, and arguments and results are **copied** between isolates (a large list costs time and memory twice). So tiny jobs are slower in an isolate than without one. For repeated work, apps keep one long-lived isolate and send it messages through `SendPort` and `ReceivePort`.

**What can cross.** Numbers, strings, lists, maps and plain objects of your own classes. Not things tied to one isolate: an open socket, a `BuildContext`, a controller. The function you pass must not capture such things by accident.

### interview
I move work to an isolate when it is CPU-bound and long enough to drop frames, such as parsing a big JSON response or processing an image. I don't use isolates for I/O, because awaiting I/O doesn't block. The costs are startup time and copying messages, so for small jobs it isn't worth it, and for repeated jobs I keep a long-lived isolate and talk to it through ports.

### task
`countPrimes(limit)` is slow on purpose. `countPrimesInBackground(limit)` is `async`, but it still runs the count **on the main isolate**: while it computes, no timer fires and nothing else can run.

Make it run the count in **another isolate**, and return the result. The checks start a timer that ticks every few milliseconds: it must keep ticking while a big count runs.

### hints
1. Marking a function async does not move its work anywhere: the loop still runs on the same thread before the Future is even returned.
2. The Isolate class has a static method that runs a function in a new isolate and gives back a Future of its result. The starter already imports its library.
3. Pass it a function that calls countPrimes with the limit, and return what you await from it.
