---
id: async
title: async def, def and the blocking call
order: 6
minutes: 33
interviewWeight: 3
topics: [asyncio, fastapi, background tasks, streaming, server-sent events]
---

## step blocking-call
title: The most expensive keyword in FastAPI
kind: predict
lang: python
answer: 3
minutes: 4

### concept
FastAPI accepts both kinds of function, and runs them in different places:

- `async def`: **on the event loop**, like every Node handler;
- plain `def`: in a **thread pool** (40 threads by default), so it may block.

```python
import time
import requests                        # a blocking HTTP client: it holds its thread until the answer is there

@app.get("/a")
async def a():
    requests.get("https://slow.test")  # takes 1 second
    return "ok"

@app.get("/b")
def b():
    requests.get("https://slow.test")  # takes 1 second
    return "ok"
```

### task
Ten clients call at the same moment. First all ten call `/a`, later all ten call `/b`. One process. How long until the last one is answered?

### choices
1. About 1 second for both
2. About 1 second for `/a`, about 10 seconds for `/b`
3. About 10 seconds for both
4. About 10 seconds for `/a`, about 1 second for `/b`

### why
`/a` runs on the event loop and never awaits anything. While `requests.get` waits, the loop is stuck: no other request, no health check, no timer. The ten calls run one after the other.

`/b` blocks too, but each call has its own thread, so they wait side by side.

In Node the whole standard library is asynchronous, so you have to go out of your way to block the loop (`readFileSync`). In Python the **default** libraries block: `requests`, `time.sleep`, `psycopg` in its plain mode, most SDKs. So the rule is: `async def` only when everything slow inside is awaited. When you are not sure, write `def`.

### interview
An async def route runs on the event loop, so one blocking call in it, such as requests or a synchronous database driver, freezes every other request of that process. A plain def route runs in a thread pool and may block. So I use async def only when I await async libraries all the way down, and plain def when I am unsure. The symptom in production is latency that goes up for every endpoint at once, health checks included, while the CPU is idle.

## step off-the-loop
title: Get the blocking calls off the loop
kind: code
lang: python
check: lib
minutes: 11

### concept
Three ways to do slow work, depending on what the library gives you:

```python
@app.get("/a")
def a():                                        # 1. only blocking calls: a plain def
    return legacy_sdk.fetch()

@app.get("/b")
async def b():                                  # 2. only async calls
    return await client.fetch()

from fastapi.concurrency import run_in_threadpool

@app.get("/c")
async def c():                                  # 3. both: push the blocking one into a thread
    old = await run_in_threadpool(legacy_sdk.fetch, 42)
    new = await client.fetch(42)
    return [old, new]
```

To wait for two things at once, `asyncio.gather(x, y)` is `Promise.all`. One difference to remember: calling an `async def` function **doesn't start it**. It only builds a coroutine, and it runs when it is awaited or wrapped in a task. So two awaits in a row are always sequential, unlike two promises created first.

Threads don't help with heavy **computation**: Python's global lock lets one thread run Python code at a time. That work belongs in another process or a job queue.

### interview
When an async route needs a blocking library, I push that call into the thread pool and await it, or I make the route a plain def. Two independent calls go into asyncio.gather, which is Promise.all, except that a coroutine doesn't start until it is awaited. Threads only help while waiting. CPU-heavy work, like parsing a large PDF, goes to another process or a queue.

### task
`vendors.py` (given) has one blocking client, `fetch_score`, and one async client, `fetch_salary`. Each call takes a moment. Fix the three routes:

- `/score/{job_id}` must not block the event loop;
- `/salary/{job_id}` must not start an event loop of its own;
- `/report/{job_id}` uses both clients, doesn't block the loop, and waits for both **at the same time**.

The answers stay the same.

### hints
1. For the score, the smallest fix is removing one keyword.
2. For the salary, do the opposite: make the route async and await the client.
3. In the report, the blocking call goes through the thread pool helper, which gives you something to await. Give that and the other coroutine to gather.

## step after-the-response
title: Work after the response
kind: code
lang: python
check: lib
minutes: 9

### concept
`BackgroundTasks` runs a function **after** the response has been sent, in the same process:

```python
from fastapi import BackgroundTasks

@app.post("/orders", status_code=201)
def create_order(body: OrderIn, tasks: BackgroundTasks):
    order = save(body)
    tasks.add_task(send_receipt, order.id)      # the function and its arguments: don't call it
    return order
```

Good for a mail or an audit line. **Not** a job queue: no retry, no record, and if the process is stopped the task is gone. For work that must happen, write it to a queue (Celery, or a table) in the same transaction.

Pass the **id**, not the object. By the time the task runs, the request's database session is closed, so an ORM object can fail on its next lazy load. Let the task open its own session.

### interview
FastAPI's BackgroundTasks run after the response in the same process, so they suit small, losable work such as a notification. They have no retries and die with the process. For anything that must happen I use a real queue. I pass ids rather than ORM objects, because the request's session is already closed when the task runs.

### task
`POST /applications` is slow because it writes the cover letter mail before it answers, and when the mail server is down the client gets a 500 although the application was saved. Fix it:

- the client gets its `201` **before** the mail is sent;
- a failing mail no longer changes the answer, and it ends up in `FAILED_MAILS` as the application's id;
- the background function takes the **id** and loads the application itself.

### hints
1. Ask for the background tasks as a parameter of the route, and add the function with its argument.
2. Write a small function of your own around the mailer: it takes the id, looks the application up, sends, and deals with the error.
3. If the mail still goes out first, look for parentheses: adding the result of a call runs the call right away.

## step token-stream
title: Stream an answer token by token
kind: code
lang: python
check: lib
minutes: 9

### concept
An AI feature shows its answer while it is being written. **Server-Sent Events** are the simplest way: one long response of small text events, which the browser reads with `EventSource` or `fetch`.

```python
from collections.abc import AsyncIterable
from fastapi.sse import EventSourceResponse, ServerSentEvent

@app.get("/clock", response_class=EventSourceResponse)
async def clock() -> AsyncIterable[ServerSentEvent]:
    for n in range(3):
        yield ServerSentEvent(event="tick", data={"n": n})      # sent at once
        await asyncio.sleep(1)
```

On the wire, an empty line ends each event:

```text
event: tick
data: {"n":0}

```

Once the first byte is out, the status is **200 and can't change**. So an error halfway has to be an event of its own, and the end should be one too: a client can't tell "finished" from "connection lost" otherwise.

If the client goes away, the generator is cancelled at its `yield` or `await`. A `try … finally` around the loop is the place to stop the model, because every further token costs money.

In older code you will see the same thing by hand: a `StreamingResponse` with `media_type="text/event-stream"` and strings that start with `data:`.

### interview
I stream model output with server-sent events: an async generator yields each token as an event, so the user sees text in the first second. The status code is already sent when something breaks halfway, so I send an explicit error event, and an explicit done event so the client can tell a finished answer from a dropped connection. When the client disconnects, the generator is cancelled, and that has to stop the model call too.

### task
`GET /jobs/{job_id}/summary` waits for the whole text. Stream it as server-sent events instead. `model.py` (given) has `stream(job_id)`, an async generator of pieces of text.

- for each piece, as soon as it is there: an event named `token` with the data `{"text": "…"}`;
- after the last one: an event `done` with the data `{"tokens": n}`;
- if the model fails on the way (`ModelError`): an event `error` with the data `{"message": "The model stopped early"}`, and no `done`.

### hints
1. The route becomes an async generator: loop over the model's pieces with async for and yield an event for each.
2. Collecting the pieces in a list first gives the right events at the wrong time.
3. Put the try around the loop. The done event belongs in the branch that runs only when nothing was raised.
