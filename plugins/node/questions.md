# Node.js interview questions

Short model answers. Say them in your own words. Each one links back to something you practised in the lessons.

### 1. How can Node handle many requests with one thread?
JavaScript runs on one thread with an event loop. Slow I/O (network, files, database) is handed to the operating system or libuv's thread pool, so the thread keeps serving other requests, and the callback or the code after `await` runs when the I/O is done. That makes Node great for I/O-heavy work like APIs and real-time apps.

### 2. What are the phases of the event loop?
Timers (`setTimeout`, `setInterval`), pending callbacks, poll (wait for I/O and run most I/O callbacks), check (`setImmediate`), and close callbacks. Between every callback, Node empties the `process.nextTick` queue and then the promise microtask queue.

### 3. `process.nextTick` vs `setImmediate` vs `setTimeout(fn, 0)`?
`nextTick` runs right after the current operation, before promise callbacks. `setImmediate` runs in the check phase, after the I/O callbacks of the current loop turn. `setTimeout(fn, 0)` runs in the timers phase of a later turn. Inside an I/O callback, `setImmediate` always comes before a zero timeout; from the main module their order is not fixed. A recursive `nextTick` can starve I/O.

### 4. Why is CPU-heavy work a problem in Node, and how do you handle it?
It blocks the one thread, so every other request waits. Making a function `async` doesn't help. I move it to worker threads (or a pool like piscina), run more processes with cluster, PM2 or containers, or, best for slow work the user doesn't wait for, put a job on a queue like BullMQ and let separate workers process it.

### 5. What is libuv's thread pool used for?
Work without a good async OS API: most `fs` calls, `dns.lookup`, `crypto.pbkdf2`/`scrypt` and `zlib`. It has 4 threads by default (`UV_THREADPOOL_SIZE`). Network I/O doesn't use it, and it never runs your JavaScript.

### 6. Worker threads vs cluster vs child processes?
Worker threads are threads in one process, each with its own event loop and heap, talking by messages (or `SharedArrayBuffer`); good for CPU work inside a request. Cluster forks copies of the whole process that share one port; good for using every core for normal traffic, and the processes must be stateless. Child processes run any program (`spawn`, `exec`, `fork`), useful for other tools or isolation.

### 7. What are streams, and why use them?
Streams process data in chunks instead of loading it all into memory: readable, writable, duplex and transform. They keep memory flat for big files, uploads, exports and proxies, and they start producing output before all input has arrived.

### 8. What is backpressure?
The mechanism that slows a fast producer down to the speed of a slow consumer. `write()` returns `false` when the writable's buffer is past its `highWaterMark`; you stop and wait for `'drain'`. `pipe` and `pipeline` handle it automatically; ignoring it in your own loops makes memory grow without limit.

### 9. `pipe` vs `pipeline`?
Both handle backpressure, but `pipe` doesn't forward errors or clean up: if one stream fails, the others stay open and the error can go unhandled. `pipeline` (from `node:stream/promises`) destroys every stream when one fails and gives one promise that rejects with the error. I use `pipeline` for every chain.

### 10. How do you read a huge file line by line?
`readline.createInterface({ input: fs.createReadStream(path), crlfDelay: Infinity })` and `for await (const line of rl)`. By hand, a Transform keeps the unfinished end of each chunk and prepends it to the next one, and pushes the leftover in `flush`.

### 11. What is an EventEmitter, and what is special about the `'error'` event?
Node's observer pattern: `on`, `once`, `off` and synchronous `emit`. Streams, servers and sockets extend it. Emitting `'error'` with no listener throws, which can crash the process, so every emitter you use needs an error listener.

### 12. How do you avoid EventEmitter memory leaks?
Remove listeners you no longer need: return an unsubscribe function, or use `events.once`, which removes its listeners when it settles. The `MaxListenersExceededWarning` is a hint that listeners are added repeatedly; the fix is cleanup, not `setMaxListeners`.

### 13. Why do Node APIs defer events with `process.nextTick`?
So a caller can attach listeners after creating an object and still hear its first event, and so callbacks are always asynchronous (never sometimes sync, sometimes async), which keeps the order predictable.

### 14. CommonJS vs ES modules?
CommonJS: `require` and `module.exports`, loaded synchronously. ESM: `import` and `export`, linked before running, always strict, top-level `await`, no `require`, `__dirname` or `__filename` (use `import.meta.dirname`, `import.meta.filename` or `createRequire`). ESM can import CommonJS; recent Node can `require()` ES modules without top-level await. New code uses ESM.

### 15. How do you handle configuration and secrets?
Environment variables, read once at startup into a typed, validated, frozen config object (with zod or envalid), failing fast with every problem listed. Secrets live in the environment or a secrets manager, never in the repo; `.env` files are not committed.

### 16. What is a graceful shutdown?
On `SIGTERM` (and `SIGINT`), stop accepting connections with `server.close`, let in-flight requests finish, close the database pool and queues, then exit with code 0, with an unref'ed safety timer that forces an exit if something hangs. Orchestrators send SIGKILL after a grace period, so it must finish in time.

### 17. What happens on an unhandled promise rejection?
Since Node 15 the process prints the error and exits with code 1, like an uncaught exception. Every promise needs an `await` or a `.catch()`. Process-level handlers should log and exit, and the process manager restarts a clean process.

### 18. How do you handle errors in async code?
`try/catch` around `await`, throw `Error` objects (with `cause` for context), handle expected error codes (`ENOENT`, `ECONNREFUSED`) and rethrow the rest, and in Express 4 pass async errors to `next`. Report errors from emitters and streams through their `'error'` event.

### 19. How would you limit concurrency and retry failures?
A queue that runs at most N jobs at once and starts the next one when any finishes (or `p-limit`). Retries use exponential backoff with jitter, a maximum number of attempts, and only for retryable errors on idempotent operations. For real background work, BullMQ on Redis gives persistence, retries and backoff out of the box.

### 20. What does Express do on top of `node:http`?
Routing by method and path with parameters, middleware chains, body parsing (`express.json()` with a size limit), helpers like `res.json` and `res.status`, and central error handling. Underneath, it's still `http.createServer` with a request stream and a response stream.

### 21. How do you write a file safely?
Write to a temporary file in the same folder, then `rename` it over the target. Rename is atomic on one file system, so readers see the old or the new file, never half of one, and a crash mid-write keeps the old data.
