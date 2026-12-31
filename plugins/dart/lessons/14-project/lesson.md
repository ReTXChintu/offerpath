---
id: project
title: "Project: a debounced search"
order: 14
minutes: 35
interviewWeight: 3
project: true
topics: [dart, flutter, streams, debounce, timers, sealed classes, state management]
---

## concept
A search box that calls the server on every key press is a classic interview task, and a classic bug source: too many requests, and an old slow answer that replaces a newer one. You will build the fix in three parts, using what the earlier lessons taught: a `Timer`, a `StreamController`, sealed state classes, and async code that knows when its answer is out of date.

Each step is its own file, so each one stands alone.

## step debouncer
title: "Part 1: a Debouncer"
kind: code
lang: dart
check: lib
minutes: 8

### concept
**Debounce** means: wait until the calls stop for a while, then act once, for the last call. Type "dart" quickly and one search runs, for "dart", not four.

The tool is a `Timer` from `dart:async`:

```dart
final timer = Timer(const Duration(milliseconds: 300), () => print('fired'));
timer.isActive;   // true until it fires or is cancelled
timer.cancel();   // it will never fire
```

A debouncer keeps **one** timer. Every new call cancels the timer that is waiting and starts a new one, so only the last call survives.

(**Throttle** is the other one: act at most once per interval while the calls keep coming. Debounce is for search boxes and autosave; throttle is for scroll and drag handlers.)

In Flutter the debouncer lives in a `State` object, and you call its `cancel()` in `dispose()`, or the timer fires after the screen is gone.

### interview
Debouncing delays an action until the input has been quiet for a set time, so a burst of events results in one action with the latest value. I implement it with a single Timer that is cancelled and restarted on every call, and I cancel it in dispose. Throttling is different: it lets one action through per interval while events continue.

### task
Finish `Debouncer`:

1. `run(action)` runs `action` after `delay`. A new call to `run` before that **drops the waiting action** and starts the wait again, so only the last action runs.
2. `cancel()` drops the waiting action, if there is one.
3. `isPending` is `true` while an action is waiting.

### hints
1. The starter makes a new timer on every call and never keeps it, so nothing can be cancelled. Keep the timer in a field.
2. In run, cancel the timer that is waiting, if there is one, before you start the new one.
3. A timer knows whether it is still active. A field that may be null needs a default when you read through it.

## step debounce-stream
title: "Part 2: debounce as a stream operator"
kind: code
lang: dart
check: lib
minutes: 12

### concept
Text changes are a stream, so debounce fits naturally as a **stream operator**: `queries.debounce(const Duration(milliseconds: 300))`. Dart's own `Stream` has no `debounce` (the `rxdart` and `stream_transform` packages add one), so writing it is a good exercise in how every operator is built:

1. Make a `StreamController` for the output.
2. In its **`onListen`**, start listening to the source. Not earlier: an operator must stay lazy.
3. Pass on what the operator lets through, with `controller.add`.
4. Pass on errors (`onError: controller.addError`), and when the source is done, close the output.
5. In **`onCancel`**, cancel the source subscription and anything else you started (here, the timer). This is the step people forget, and it is what a leak looks like.

For debounce, step 3 becomes: remember the newest value, restart a timer, and add the value when the timer fires. When the source closes while a value is still waiting, send that value at once and then close, so the last thing the user typed is not lost.

An extension method makes it read like a built-in: `extension DebounceStream<T> on Stream<T>`.

### interview
A custom stream operator wraps a source in a new StreamController: it subscribes to the source in onListen so it stays lazy, forwards values, errors and done, and cancels the source subscription and its own timers in onCancel. Debounce keeps the latest value and a timer that restarts on each event, emits when the timer fires, and flushes the pending value when the source closes.

### task
The starter's `debounce` is wired correctly but lets every value straight through. Make it debounce:

1. A value comes out only when the source has been **quiet for `delay`** after it. Newer values replace the one that is waiting.
2. When the **source closes**, a waiting value comes out **at once**, and then the output closes.
3. When the listener **cancels**, the source subscription and the timer are cancelled too.
4. Errors still pass through, and nothing is listened to before the output is listened to (both already work in the starter: keep them working).

### hints
1. You need three things next to the subscription: a timer, the value that is waiting, and whether a value is waiting at all (the value itself may be null, so it can't tell you).
2. On each value: remember it, cancel the timer and start a new one. When the timer fires, add the remembered value to the controller.
3. On done: cancel the timer, send the waiting value if there is one, then close the controller.
4. On cancel: cancel the timer as well as the subscription.

## step search-controller
title: "Part 3: the search controller"
kind: code
lang: dart
check: lib
minutes: 15

### concept
Now the piece a Flutter screen would use. It takes the text from the search field and exposes a stream of **states** to draw:

```dart
sealed class SearchState {}          // Idle, Loading(query), Results(query, items), Failed(query, message)
```

A `StreamBuilder` (or a Bloc, which is this same shape) switches over the state, and because the class is sealed, the compiler makes sure every state is drawn.

The hard part is the **race**. The user types "dart", the request is slow, they type "dartpad", that request is fast. The answers arrive in the wrong order: "dartpad" first, then "dart", and the old answer overwrites the new one on screen. Debouncing makes this rarer but does not prevent it.

The fix is to know, when an answer arrives, whether it is still wanted. A simple way is a **generation counter**: every new search (and every reset to idle) increases a number and remembers its own value; when its answer arrives, it compares. If the number has moved on, the answer is **dropped**.

```dart
final mine = ++_generation;
final items = await _search(query);
if (mine != _generation) return;      // someone newer is in charge
```

The same check protects you after `dispose()`: an answer that arrives for a closed screen must not be added to a closed stream (that throws a `StateError`).

### interview
For search-as-you-type I debounce the input, skip queries that are too short or unchanged, and model the UI as sealed states: idle, loading, results and failure. The important bug is the out-of-order response, where a slow earlier request finishes after a later one. I tag each request with a generation number, or cancel the previous one, and ignore any response that is no longer the latest. I also guard against emitting after dispose.

### task
The starter searches on every key press and lets any answer replace the state. Make `SearchController` follow these rules:

1. `onQueryChanged(text)` **trims** the text. If it is shorter than `minLength`, the state becomes `SearchIdle` at once, and a search that is waiting or running is dropped.
2. Otherwise the search starts only after `delay` **with no further typing**: the state becomes `SearchLoading(query)` and `search(query)` is called.
3. If the query is **the same as the one searched last**, nothing happens.
4. When the answer arrives **and this is still the latest search**, the state becomes `SearchResults(query, items)`. An answer for an older query is **ignored**.
5. When the search throws, the state becomes `SearchFailed(query, message)` with the error's text as the message (again, only if it is still the latest).
6. `dispose()` cancels the timer and closes `states`. Nothing is searched or emitted after it, and a late answer causes no error.

`state` always returns the latest state, and `states` is a broadcast stream of every change.

### hints
1. Three fields carry the logic: the timer for the debounce, the last query that was searched, and a generation number that goes up with every new search and every return to idle.
2. In onQueryChanged: trim, cancel the timer, handle the short text, and otherwise start a timer that runs the search with that query.
3. When the timer fires: stop if the query equals the last searched one. Otherwise remember it, take a new generation number, emit loading, and await the search inside a try.
4. After the await, in both the success and the failure path, compare your generation number with the current one and with whether the controller was disposed, before you emit.
5. Emitting must be safe after dispose: check that the stream controller is not closed before adding to it.
