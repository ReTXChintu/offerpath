---
id: breaker
title: Circuit breaker and bulkhead
order: 3
minutes: 15
interviewWeight: 3
topics: [microservices, circuit breaker, bulkhead, resilience, cascading failure]
---

## step circuit-breaker
title: A circuit breaker
kind: code
lang: javascript
check: script
minutes: 9

### concept
A timeout limits one call. But if a service is down for ten minutes, why should every request wait for its timeout first? A **circuit breaker** remembers. It has three states:

- **closed**: calls go through. It counts failures in a row; at a limit it opens.
- **open**: calls fail **at once**, without touching the service. You answer fast, and the service gets room to recover.
- **half-open**: after a cool-down, **one** trial call is let through. If it works, the breaker closes. If it fails, it opens again for another cool-down.

What counts as a failure matters. A 404 or a 400 means the service is healthy and your request was wrong: it must not open the breaker, and it resets the count like any answer. Timeouts, connection errors and 5xx count.

When it is open, the caller needs a plan: a cached value, a page without that part, or an honest "try again later". In Node, `opossum` is the usual library; service meshes such as Istio do it outside your code. You will rarely write one yourself, but interviewers like to ask for it, and writing it once makes the states clear.

### interview
A circuit breaker stops calling a dependency that keeps failing. Closed means calls pass and failures are counted; after a limit it opens and calls fail immediately, so I answer fast and the dependency can recover. After a cool-down it is half-open and lets one trial through: success closes it, failure opens it again. Only timeouts, connection errors and 5xx count, not a 404. And I decide what the user gets while it is open, for example a cached value.

### task
Write `createBreaker(call, { maxFailures, coolDownMs })`. It returns an async function that passes its arguments on to `call`:

- **closed**: return what `call` returns, or throw its error. After `maxFailures` failures **in a row**, open.
- A failure is an error without a `status`, or with a status of 500 or more. Any other error is an answer: throw it, but reset the count, like a success does.
- **open**: throw an `Error` with the code `'CIRCUIT_OPEN'` without calling `call`.
- `coolDownMs` after it opened, the next request is the trial. While the trial runs, other requests still get `'CIRCUIT_OPEN'`. The trial works (or gets an answer such as a 404): closed again. It fails: open for another `coolDownMs`.

### hints
1. Three small pieces of memory are enough: the number of failures in a row, the time it opened (or nothing), and whether a trial is running.
2. Decide at the top of the returned function whether this request may pass. If it is the trial, note that before you wait for the call: other requests arrive in the meantime.
3. After a failure there are two reasons to open: the count reached the limit, or this was the trial. After anything else, forget the count and the opening time.

## step bulkhead
title: A bulkhead around a slow dependency
kind: code
lang: javascript
check: script
minutes: 6

### concept
A ship's hull has walls inside, so one leak doesn't fill the whole ship. In a service, a **bulkhead** gives each dependency its own limited share of what you have. If the recommendations service is slow, at most, say, 10 requests wait for it. Without the limit, thousands pile up there, and checkout, which doesn't need recommendations at all, dies with them.

The parts:

- a **limit** on calls in progress;
- a **short** waiting line for small peaks;
- when that is full too: **reject at once** (load shedding). A quick "no" is better than a slow one.

The same idea in other places: a separate connection pool per dependency, separate worker pools, CPU and memory limits per container.

It is close to a concurrency-limited queue, with one important difference: a job queue may grow, a bulkhead must not. An endless line only hides the problem.

### interview
A bulkhead limits how much of my service one dependency can use: a maximum number of calls in progress, a short queue, and an immediate rejection when that is full. So a slow recommendations service can't take all connections and bring checkout down with it. I use it together with timeouts and a circuit breaker: the timeout limits one call, the bulkhead limits how many wait, and the breaker stops calling.

### task
Write `createBulkhead({ limit, queue })`. It returns `run(task)`, where `task` is a function returning a promise:

- at most `limit` tasks run at once, and `run` settles like the task's own promise;
- up to `queue` more wait, and start in the order they came, as soon as a place is free (also after a task **fails**);
- when the line is full too, `run` rejects at once with an `Error` with the code `'BULKHEAD_FULL'`, and that task never starts.

### hints
1. Keep a count of running tasks and an array for the line. A request finds a free place, a place in the line, or neither.
2. A waiting request can be a promise whose resolve function sits in the array. A task that ends, well or badly, either hands its place to the first in the line or gives it back.
