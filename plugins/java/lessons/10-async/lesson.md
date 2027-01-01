---
id: async
title: Executors, virtual threads and CompletableFuture
order: 10
minutes: 20
interviewWeight: 3
topics: [java, executorservice, thread pool, virtual threads, project loom, completablefuture, concurrenthashmap, semaphore, future]
---

## step virtual-threads
title: Many slow calls, a few at a time
kind: code
lang: java
check: lib
minutes: 7

### concept
You don't start raw threads; you hand tasks to an **`ExecutorService`**:

```java
try (var pool = Executors.newFixedThreadPool(10)) {       // closes since Java 19
    Future<String> f = pool.submit(() -> api.load(7));    // starts on a pool thread
    String result = f.get();                              // waits; a failure comes as an ExecutionException
}                                                         // close() waits for all tasks and ends the threads
```

A platform thread is a thread of the operating system and reserves about 1 MB of stack, so a server has hundreds of them, not a million. A thread that waits for a database does nothing, and still occupies its place.

**Virtual threads** (final in Java 21) solve that: the JVM runs a great many of them on a few platform threads, and puts one aside while it waits for I/O. You write simple blocking code and get the scale you know from Node's event loop, without `async`/`await`. In Spring Boot it is one setting: `spring.threads.virtual.enabled=true`.

```java
try (var each = Executors.newVirtualThreadPerTaskExecutor()) { … }    // a new thread per task, no pool
```

They don't make calculations faster, and you don't pool them. What the pool size used to limit, such as calls to a weak service, you now limit yourself, with a **`Semaphore`**: `acquire()` before the call, `release()` in a `finally`.

### interview
Platform threads map to operating system threads and are costly, so I size a pool for them. Virtual threads, final in Java 21, are cheap: the JVM unmounts one while it blocks on I/O, so one thread per request scales and I can keep plain blocking code. They don't help CPU-bound work. I don't pool them; if a downstream service needs protection, I use a semaphore. Before Java 24 a virtual thread that blocked inside synchronized pinned its carrier thread.

### task
Write `Loader.loadAll(ids, api)`. `api.load(id)` blocks for about 30 ms.

- It returns the results **in the order of the ids**.
- The calls run at the same time, but never more than **20** at once: the service behind it refuses more.
- When a load fails, `loadAll` throws (any exception will do).
- When `loadAll` returns, none of its threads is left.

Virtual threads with a semaphore or a fixed pool of 20: both are right.

### hints
1. Submit every task first and keep the futures in a list; only then ask them for their results, one by one in that order.
2. If you ask for each result right after submitting it, the calls run one after another again.
3. With one virtual thread per task nothing limits the calls, so each task has to get a permit around its call, and give it back even when the call fails.

## step completable-future
title: Combine two answers with CompletableFuture
kind: code
lang: java
check: lib
minutes: 7

### concept
A `CompletableFuture` is Java's promise:

| JavaScript | CompletableFuture |
|---|---|
| `new Promise` that runs `load()` | `supplyAsync(() -> load(), executor)` |
| `.then(x => x + 1)` | `.thenApply(x -> x + 1)` |
| `.then(x => other(x))` (a promise) | `.thenCompose(x -> other(x))` |
| `Promise.all([a, b])` with both values | `a.thenCombine(b, (x, y) -> …)`, or `allOf(a, b)` |
| `.catch(e => 'x')` | `.exceptionally(e -> "x")` |
| a timeout with `Promise.race` | `.orTimeout(1, SECONDS)`, `.completeOnTimeout("x", 1, SECONDS)` |
| `await p` | `p.join()` (blocks the thread) |

Two calls run in parallel when both are **started** before you combine them. In `a.thenCompose(x -> loadB())` the second starts only after the first.

Without an executor, `supplyAsync` runs on the common pool, which has about one thread per core and is shared by the whole program, so don't block there.

### interview
CompletableFuture is close to a promise: thenApply maps, thenCompose chains another async call, thenCombine joins two that run in parallel. I start independent calls first and combine them afterwards, put a timeout on each remote call, and use exceptionally for a fallback on the optional part. For blocking work I pass my own executor instead of the common pool. With virtual threads, plain blocking code is often simpler.

### task
Write `JobPage.load(id)`, which returns a `CompletableFuture<String>` **at once**, without waiting:

- It asks for the title and the rating **at the same time**, and gives `"<title> (<rating>)"`, for example `"Java Developer (4.2)"`.
- The rating is optional: if that call fails, or has no answer after 200 ms, the result is `"<title> (no rating)"`.
- If the title fails, the whole page fails.

### hints
1. Call both services first and keep the two futures in variables.
2. Make the rating a future of text that can't fail any more, before you combine: first map it, then give it a value for the timeout and one for the exception.
3. The timeout value and the fallback after an error are the same text.

## step concurrent-map
title: ConcurrentHashMap, used right
kind: code
lang: java
check: lib
minutes: 6

### concept
A `HashMap` that several threads change loses entries, or worse. `Collections.synchronizedMap` puts one lock around everything. A **`ConcurrentHashMap`** locks only the bucket that is written, and reads need no lock. It takes no `null`, neither as key nor as value.

But safe methods don't make a **sequence** of them safe:

```java
if (!cache.containsKey(id))          // two threads can both get here
    cache.put(id, load(id));         // and both load
```

For that the map has atomic compound methods: `putIfAbsent`, `computeIfAbsent(key, k -> load(k))` (runs the function at most once per key, and other threads for that key wait), `merge(key, 1, Integer::sum)` and `compute`. Keep the function short, and never change the same map inside it.

### interview
ConcurrentHashMap locks single buckets for writes and lets reads through without a lock, so it scales far better than a synchronized map. Its single operations are atomic, but check-then-act over two calls is still a race, so I use computeIfAbsent, merge or putIfAbsent. computeIfAbsent runs the loader once per key, which also protects against a cache stampede.

### task
Repair the class `CompanyCache`, which many request threads share:

1. `get(id, loader)`: each id is loaded **once**, also when 30 threads ask for it at the same moment, and all get that one object.
2. `count(id)` adds one visit; `visits(id)` returns how many there were, 0 for none. No visit may be lost.

### hints
1. The type of the map is right for neither of the two fields yet, and changing the type alone is not enough.
2. Look for the one method that means "get it, or load and store it", as a single step.
3. Counting is reading, adding and writing. merge does the three as one.
