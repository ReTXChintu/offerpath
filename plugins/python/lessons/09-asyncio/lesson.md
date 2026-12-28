---
id: asyncio
title: async and await with asyncio
order: 9
minutes: 20
interviewWeight: 3
topics: [python, asyncio, async, await, gather, coroutines, concurrency, semaphore, timeouts]
---

## step async-vs-js
title: asyncio for a JavaScript developer
kind: read
minutes: 4

### concept
The syntax looks the same as JS, `async def` and `await`, but three things differ.

**1. No loop runs by itself.** Node always has an event loop. A Python script starts one with `asyncio.run(main())`, which runs until `main` finishes. (FastAPI and other async frameworks run the loop for you.)

**2. Coroutines are lazy.** Calling an `async def` function doesn't start it; it returns a **coroutine object** that runs only when awaited or scheduled. A JS promise starts at once.

```python
async def fetch(n):
    await asyncio.sleep(1)
    return n

c = fetch(1)                       # nothing happens yet (a warning if never awaited)
await c                            # now it runs
task = asyncio.create_task(fetch(2))   # scheduled now, like a started promise
```

**3. Running things at the same time** is explicit:

| JavaScript | Python |
|---|---|
| `Promise.all([a(), b()])` | `await asyncio.gather(a(), b())` |
| `Promise.allSettled(...)` | `await asyncio.gather(..., return_exceptions=True)` |
| `Promise.race(...)` | `asyncio.wait(tasks, return_when=FIRST_COMPLETED)`, then cancel the rest |
| a timeout with `AbortSignal.timeout` | `await asyncio.wait_for(coro, 2)` or `async with asyncio.timeout(2):` |
| a pool of N | `asyncio.Semaphore(N)` |

Since 3.11, **`asyncio.TaskGroup`** is the safe way to start several tasks: if one fails, the others are cancelled and the errors come out together.

**One thread, like Node.** `await` gives the loop to other tasks; a **blocking** call (`time.sleep`, `requests.get`, heavy CPU work) stops everything. Use `await asyncio.sleep`, an async client (httpx, aiohttp), or `await asyncio.to_thread(blocking_fn)` for old blocking code.

**In this playground**, Python runs in WebAssembly, where `asyncio.run()` isn't available. You write `async def` functions, and the checks `await` them for you. Everything else (`gather`, `wait_for`, `Semaphore`, `TaskGroup`) is real asyncio.

### interview
asyncio is single-threaded cooperative concurrency, like Node's event loop, but the loop is started explicitly with asyncio.run, and coroutines are lazy: nothing runs until it is awaited or wrapped in a task. gather is the equivalent of Promise.all, and with return_exceptions it behaves like allSettled. Blocking calls freeze the whole loop, so I use async libraries or asyncio.to_thread for blocking code.

## step gather
title: gather is Promise.all
kind: code
lang: python
check: lib
minutes: 5

### concept
`await asyncio.gather(c1, c2, c3)` runs the coroutines **at the same time** and returns their results **in the order you passed them**, not the order they finished. With a list, spread it: `gather(*coros)`.

If one raises, `gather` raises that error (the others keep running in the background). With **`return_exceptions=True`** it never raises; the error objects are returned in the list in place of results, like `Promise.allSettled`.

A common bug is awaiting in a loop: `for i in ids: results.append(await fetch(i))` runs them **one after another**, so ten 200 ms calls take 2 seconds instead of 200 ms.

### interview
asyncio.gather runs awaitables concurrently and returns the results in argument order, like Promise.all. By default the first exception propagates; with return_exceptions=True the exceptions come back as values, like allSettled. Awaiting inside a for loop runs the calls sequentially, so I build the coroutines first and gather them.

### task
`fetch` is an async function: `await fetch(job_id)` returns a job, or raises.

1. `fetch_all(ids, fetch)` returns the list of jobs, in the order of `ids`, fetching them **all at the same time** (five calls of 0.2 s must take well under a second).
2. `fetch_settled(ids, fetch)` never raises; it returns one tuple per id, in order: `("ok", job)` or `("error", "<the error's message>")`.

### hints
1. Build one coroutine per id with a comprehension, then await gather with the list spread into it.
2. For the settled version, ask gather to return exceptions instead of raising; then turn each result into a tuple, checking with isinstance whether it is an exception.

## step timeouts
title: Timeouts and racing
kind: code
lang: python
check: lib
minutes: 6

### concept
**A timeout**: `await asyncio.wait_for(coro, timeout=2)` returns the result, or **cancels** the coroutine and raises `TimeoutError` after 2 seconds. Since 3.11 the same can be written as a block: `async with asyncio.timeout(2): ...`. (In 3.11+ `asyncio.TimeoutError` is the built-in `TimeoutError`.)

**A race** (first result wins):

```python
tasks = [asyncio.create_task(f()) for f in fns]
done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
for task in pending:
    task.cancel()                 # don't leave losers running
winner = done.pop().result()      # re-raises if the winner failed
```

**Cancelling** a task raises `asyncio.CancelledError` inside it at its current `await`; a `finally` there still runs, so it can clean up.

### interview
For timeouts I use asyncio.wait_for or the asyncio.timeout context manager, which cancel the work and raise TimeoutError. To race several calls I create tasks, wait with FIRST_COMPLETED, take the winner's result and cancel the pending tasks, because unlike JS promises, unneeded asyncio tasks can and should be cancelled.

### task
1. `with_timeout(coro, seconds, default)` awaits `coro`; if it takes longer than `seconds`, it returns `default` instead (and the slow coroutine is cancelled).
2. `fastest(fns)`: `fns` is a list of async functions with no arguments. Start them all, return the result of the first one to finish, and **cancel** the others.

### hints
1. wait_for raises TimeoutError when the time is up; catch it and return the default.
2. In fastest, make a task from each function's coroutine, wait for the first completed, cancel every pending task, and return the result of the one that is done.

## step semaphore
title: At most N at a time
kind: code
lang: python
check: lib
minutes: 5

### concept
`gather` over 1,000 ids starts 1,000 requests at once: the API rate-limits you, or the database runs out of connections. **`asyncio.Semaphore(n)`** lets at most `n` tasks into a block at the same time; the others wait at `async with` until a place is free:

```python
sem = asyncio.Semaphore(5)

async def one(i):
    async with sem:              # waits here while 5 are already inside
        return await fetch(i)
```

Make the semaphore **inside** the function that uses it (or per event loop), and wrap only the part that needs limiting.

### interview
To bound concurrency I wrap each call in async with on an asyncio.Semaphore of size N and gather all of them: everything is scheduled at once, but only N run inside the block at any time, which protects rate limits and connection pools. It's the asyncio version of a promise pool.

### task
Write `fetch_limited(ids, fetch, limit)`: like `fetch_all`, results in the order of `ids`, but never more than `limit` calls of `fetch` running at the same time. (With 6 ids of 0.1 s each and a limit of 2, it takes about 0.3 s.)

### hints
1. Make a Semaphore with the limit at the start of fetch_limited.
2. Write a small inner async function that enters the semaphore with async with and awaits fetch for one id; then gather that function over all the ids.
