---
id: production
title: Config, crashes and graceful shutdown
order: 8
minutes: 16
interviewWeight: 3
topics: [node, node.js, environment variables, config, graceful shutdown, sigterm, unhandled rejection]
---

## step config
title: Validate config at startup
kind: code
lang: javascript
check: script
minutes: 6

### concept
Settings that change per environment (ports, database URLs, API keys) come from **environment variables**: `process.env.DATABASE_URL`. Secrets live in the environment or a secrets manager, never in the code, and `.env` files are never committed. (Node 20.6+ can load one itself: `node --env-file=.env app.js`.)

Every value in `process.env` is a **string or `undefined`**. `process.env.PORT` is `'3000'`, not `3000`, and a missing variable is `undefined`. Typical bugs: `Number('abc')` is `NaN`, `'false'` is truthy.

So read the environment **once, at startup**, in one place:

- convert types (numbers, booleans, lists);
- apply defaults;
- check required values and allowed values;
- if anything is wrong, **fail at once** with one message that lists **every** problem. Crashing at boot is much better than crashing at 3 a.m. on the first request that needs the value.

Libraries like `zod` or `envalid` do this; the idea is what matters.

### interview
I read environment variables once at startup into a typed config object: convert strings to numbers and booleans, apply defaults, and validate required and allowed values. If something is wrong the app fails immediately with a message listing every problem, instead of failing later on a request. Secrets come from the environment or a secrets manager and are never committed.

### task
Write `loadConfig(env)` (`env` is an object like `process.env`). It returns a **frozen** object:

| Field | From | Rule |
|---|---|---|
| `port` | `PORT` | a whole number from 1 to 65535; default `3000` |
| `databaseUrl` | `DATABASE_URL` | required; must start with `postgres://` or `postgresql://` |
| `nodeEnv` | `NODE_ENV` | `development`, `production` or `test`; default `development` |
| `debug` | `DEBUG` | `true` only for the string `'true'`; default `false` |

If anything is wrong, throw **one** `Error`. Its message starts with **`Invalid config:`** and names **every** bad variable (`PORT`, `DATABASE_URL`, `NODE_ENV`), not only the first.

### hints
1. Collect problems in a list instead of throwing at the first one. Check each variable, push a short sentence naming it when it is wrong, and throw once at the end if the list is not empty.
2. For the port, convert with Number and test that the result is an integer in range. Remember that every value in the environment is a string, so compare the debug flag with the string true.

## step graceful-shutdown
title: Graceful shutdown on SIGTERM
kind: code
lang: javascript
check: script
minutes: 6

### concept
When Docker, Kubernetes, PM2 or systemd stop your app (a deploy, scaling down), they send **`SIGTERM`** first, and after a grace period (10 s in Docker, 30 s in Kubernetes) **`SIGKILL`**, which can't be caught.

If you do nothing, Node exits at once on SIGTERM, and every request in progress is cut off: a user's payment, half-written data. A **graceful shutdown**:

1. `process.on('SIGTERM', …)` catches the signal;
2. `server.close(callback)` **stops accepting** new connections and calls back when the requests in progress have **finished**;
3. close the database pool, flush logs, finish queue jobs;
4. `process.exit(0)` (or let the process end by itself);
5. a **safety timer** forces `process.exit(1)` after a few seconds if something hangs; call `.unref()` on it so the timer alone doesn't keep the process alive.

Handle `SIGINT` (Ctrl+C) the same way. On Windows there are no real signals, but Node emits `SIGINT` for Ctrl+C; the check sends `SIGTERM` with `process.emit('SIGTERM')` so it works on every OS.

### interview
On SIGTERM I stop accepting new connections with server.close, let in-flight requests finish, close the database pool and other resources, then exit with code 0. A safety timer, unref'ed, forces an exit if something hangs past the grace period, because the orchestrator will SIGKILL us anyway. That way deploys and scale-downs don't cut off users' requests.

### task
`start()` starts the server on a free port and resolves with it. `GET /slow` answers `done` after 300 ms. Add graceful shutdown on `SIGTERM`:

- stop accepting new connections at once;
- let a `/slow` request that is already running **finish** with `done`;
- then call `closeDb()` (given) and exit with code **0**;
- add a safety timer of 5 seconds that exits with code 1 (unref it).

The check starts your server in its own process, starts a `/slow` request, sends `SIGTERM`, tries a new request, and watches the exit code.

### hints
1. Register a listener for the SIGTERM event on process inside start. In it, call close on the server and pass a callback.
2. In the close callback, await closeDb and then exit with code zero. Before calling close, start a timer that exits with code one, and call unref on it.

## step unhandled
title: What an unhandled rejection does
kind: predict
minutes: 3
answer: 2

### concept
A promise that rejects with nobody to catch it is an **unhandled rejection**. Since **Node 15**, the default (`--unhandled-rejections=throw`) is to treat it like an uncaught exception: Node prints the error and **exits with code 1**. Old tutorials that say "it only prints a warning" are out of date.

Common ways to get one:

- calling an async function without `await` and without `.catch()` ("fire and forget");
- `await`ing inside a `try` but starting the promise outside it;
- an `async` callback passed to something that ignores the returned promise (an EventEmitter listener, `forEach`, `setTimeout`).

What to do:

- `await` or `.catch()` every promise; in Express 4, pass async errors to `next(err)` (Express 5 does it for you);
- keep `process.on('unhandledRejection')` and `process.on('uncaughtException')` handlers only to **log and exit**: after an uncaught exception the process may be in a broken state. Let PM2, Docker or Kubernetes start a fresh one.

### interview
Since Node 15 an unhandled promise rejection crashes the process with exit code 1, like an uncaught exception. I make sure every promise is awaited or has a catch, and I use the process-level handlers only to log the error and exit, letting the process manager restart a clean process, because the state after an uncaught error can't be trusted.

### task
`index.mjs` on Node 22. What happens?

```js
async function sendWelcomeEmail() {
  throw new Error('SMTP down');
}

sendWelcomeEmail();            // no await, no catch
setTimeout(() => console.log('still running'), 100);
```

### choices
1. It prints `still running` and exits with code 0; the error is ignored
2. It prints a warning about the rejection, then `still running`, and exits with code 0
3. It prints the error and exits with code 1; `still running` is never printed
4. It prints `still running`, then the error, and exits with code 1

### why
The rejection is not handled by the end of that turn of the event loop, so Node treats it as an uncaught error: it prints `Error: SMTP down` and exits with code 1 before the timer fires.
