---
id: servers
title: How a Python server handles requests
order: 1
minutes: 11
interviewWeight: 3
topics: [asgi, wsgi, uvicorn, gunicorn, fastapi, django]
---

## concept
This lab is about Python **web frameworks**, for someone who already writes Express and NestJS and knows SQL. It doesn't teach the Python language: that is the Python lab.

**What is real here.** Your code runs in a real Python 3.14 with the real FastAPI, Pydantic, SQLAlchemy, Alembic, Django, Django REST Framework and Flask. The checks send requests to your app inside the same process, the way each framework's own test client does.

**What is not.** No server program runs and no port is opened, so Gunicorn and Uvicorn appear in questions, not in checks. The database is SQLite in memory, and where PostgreSQL behaves differently the step says so. Celery needs a broker and a worker, so it is a read-and-predict step. Passing these steps is good practice. It is not production experience with Python, and an interviewer should hear it that way: "I have built production APIs in Node, and I have worked through FastAPI and Django in exercises."

## step asgi-app
title: An app is one function
kind: code
lang: python
check: lib
minutes: 8

### concept
In Node, the HTTP server lives in your process: `http.createServer((req, res) => …)`. In Python the **server** and the **app** are separate programs that agree on an interface:

| | WSGI (2003) | ASGI (2018) |
|---|---|---|
| the app is | `def app(environ, start_response)` | `async def app(scope, receive, send)` |
| one call handles | one request, start to end, on one thread | one connection, as a coroutine on an event loop |
| can it stream both ways, or do WebSockets? | no | yes |
| servers | Gunicorn, uWSGI | Uvicorn, Hypercorn, Granian |
| frameworks | Flask, Django (classic) | FastAPI, Starlette, Django (async) |

An ASGI app gets three things:

- `scope`: a dict about the connection: `type` (`"http"`, `"websocket"`, `"lifespan"`), `method`, `path`, `headers`;
- `receive`: awaited for the next incoming event. The body comes in pieces: `{"type": "http.request", "body": b"…", "more_body": True}`;
- `send`: awaited with each outgoing event: first the status and headers, then the body.

```python
await send({
    "type": "http.response.start",
    "status": 200,
    "headers": [(b"content-type", b"text/plain")],   # bytes, in pairs
})
await send({"type": "http.response.body", "body": b"Hello"})
```

FastAPI is this function with a lot of help around it. You will never write one by hand at work, but once you have, middleware, streaming and "why does my body arrive empty" stop being magic.

### interview
WSGI is the older, synchronous contract: the server calls the app once per request and the worker is busy until it returns. ASGI is the async one: the app is a coroutine that receives and sends events, so one process can hold many slow connections, stream, and do WebSockets. Flask and classic Django are WSGI, FastAPI is ASGI. The closest thing in Node is the request listener you pass to the HTTP server, except that in Python the server is a separate program.

### task
Write `app` as a bare ASGI application, with no framework:

- `GET /health` answers `200` with the JSON `{"status": "ok"}`;
- `POST /echo` reads the **whole** body and answers `200` with `{"bytes": n}`, the number of bytes that came in;
- anything else answers `404` with `{"detail": "Not Found"}`.

Every answer has the header `content-type: application/json`.

### hints
1. Write a small helper that takes send, a status and a dict, and sends the two events. Then the app itself is three branches.
2. A large body comes in several events. Keep receiving, and keep adding up, until an event says there is no more.
3. The flag for "more to come" can be missing from an event, and missing means there is no more.
4. Header names and values, and the body, are bytes: turn the dict into JSON text, then encode it.

## step sync-workers
title: Eight requests, four workers
kind: predict
lang: bash
answer: 1
minutes: 3

### concept
A **sync** Gunicorn worker is a process that handles one request at a time. While that request waits for the database, the worker waits too. So a WSGI deployment gets its concurrency from the number of workers (and threads), not from an event loop.

```bash
# A classic Django app behind four sync workers
gunicorn config.wsgi --workers 4
```

Every request to this app spends **1 second** waiting for a slow database query, and almost no CPU time.

### task
Eight requests arrive at the same moment. When is the last one answered?

### choices
1. After about 1 second
2. After about 2 seconds
3. After about 4 seconds
4. After about 8 seconds

### why
Four workers take the first four requests and wait with them for a second. The other four wait in the queue and start when the first ones are done: about 2 seconds.

One Node process, or one ASGI process with an async database driver, would answer all eight after about 1 second, because waiting costs it nothing. That is the whole argument for ASGI when requests mostly wait.

It is not an argument when requests mostly **compute**. There, more processes help and an event loop doesn't. A common rule for sync workers is (2 × CPU cores) + 1, and threads (`--threads 8`) are the cheap way to let a sync app wait for more things at once: Python's global lock is released while a thread waits for the network.

### interview
Sync workers handle one request each, so four workers with one-second queries answer four requests a second however idle the CPU is. I would add threads or workers for a WSGI app, or use an async stack when requests mostly wait on other services. For CPU-heavy work neither threads nor async helps, and I would use more processes or a queue.
