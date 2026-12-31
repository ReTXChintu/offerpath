---
id: interceptors
title: "Interceptors, with just enough RxJS"
order: 8
minutes: 22
interviewWeight: 3
topics: [nestjs, nestjs interceptors, nestjs response mapping]
---

## concept
An interceptor wraps the handler. `next.handle()` returns an **Observable**: a value that will arrive later, like a promise, except that nothing runs until somebody subscribes (Nest does) and that you can put steps in between with `pipe`. Six operators cover almost every interceptor:

| Operator | Does |
|---|---|
| `map(fn)` | changes the value |
| `tap(fn)` | looks at the value, changes nothing |
| `catchError(fn)` | receives an error; returns another Observable or throws again |
| `finalize(fn)` | runs at the end, after a success or an error |
| `timeout(ms)` | fails with a `TimeoutError` when nothing came in time |
| `of(value)` | not an operator: an Observable that gives this value at once |

Your handlers may go on returning plain values and promises. Nest turns them into an Observable for the interceptors.

## step timing
title: Time the handler, also when it fails
kind: code
lang: typescript
check: script
minutes: 6

### concept
Code before `next.handle()` runs before the handler. Code after it, **on the next line**, does not run after the handler: `handle()` only describes the work, and the work hasn't started yet. "After" has to go into the pipe:

```ts
intercept(context: ExecutionContext, next: CallHandler) {
  console.log('before');
  return next.handle().pipe(tap(() => console.log('after')));
}
```

`tap(fn)` only sees successes. For both cases give it an object:

```ts
tap({
  next: (value) => console.log('worked'),
  error: (error) => console.log('failed', error.message),
})
```

The error still goes on to the exception filters: `tap` never catches.

### interview
An interceptor's before part is normal code, and its after part goes in the RxJS pipe on next.handle, because the handler hasn't run yet when handle returns. For timings I use tap with both a next and an error handler, so slow failures are measured too, and the error still reaches the exception filter.

### task
`TimingInterceptor` always records about 0 ms, and calls every request a success. Fix it: after each request, `metrics.record` gets **one** entry with the name (`JobsController.slow`), the real time in `ms`, and `ok`: true for a success, false for an error. Answers and errors must stay as they are.

### hints
1. When does the line after next.handle run: before or after the handler? Where can you put code that runs once the handler is done?
2. Keep the start time where it is. Pipe the result of handle through tap with an object that has a next and an error function, and record in both, with ok true in one and false in the other.

### why
The recording moved to the point where the Observable gives its value or its error, so the time is real and failures count. Metrics that only see successes look best on the worst days.

## step envelope
title: One response shape
kind: code
lang: typescript
check: script
minutes: 5

### concept
Suppose every successful answer should look like `{ "data": …, "requestId": "…" }`. Writing that in each handler is noise, and somebody will forget it. `map` in an interceptor does it once:

```ts
return next.handle().pipe(map((value) => ({ value, at: new Date().toISOString() })));
```

Things to know:

- Handlers keep returning plain domain values, so they are easy to test.
- **Errors don't pass through `map`.** Their shape is the exception filter's job, the next lesson.
- A `StreamableFile` goes through `map` like any other value, so an app with downloads has to pass it on unchanged.
- A handler that takes `@Res()` answers by itself, so the mapped value is ignored, unless you say `@Res({ passthrough: true })`.
- Register it with `APP_INTERCEPTOR` to cover all routes.

`ClassSerializerInterceptor` is a ready-made one: it applies `@Exclude()` and `@Expose()` from class-transformer to the class instances you return, for example to keep a password hash out of the answer.

### interview
For a consistent success shape I use a global interceptor with the map operator, so handlers return plain data and the envelope is added in one place. Errors don't go through map, so their shape belongs to an exception filter. To hide fields like password hashes I return class instances and use the ClassSerializerInterceptor.

### task
Write `EnvelopeInterceptor` and register it for the whole app in `AppModule`. Every successful answer becomes

```json
{ "data": "what the handler returned", "requestId": "the x-request-id header, or null" }
```

A handler that returns nothing gives `"data": null`. Errors stay as Nest writes them.

### hints
1. The handlers are fine. Which operator changes the value on its way out, and which token registers an interceptor for every route?
2. Read the header from the request in the context, then pipe handle through map to an object with both keys. Use null when the value or the header is undefined. Provide APP_INTERCEPTOR with the class in the module.

### why
Three handlers, no change in any of them. `undefined` became `null` on purpose: JSON leaves out undefined keys, and a client that reads `data` should always find it.

## step cache
title: Answer without the handler
kind: code
lang: typescript
check: script
minutes: 6

### concept
An interceptor doesn't have to call `next.handle()`. If it returns another Observable, the handler (and the pipes) never run:

```ts
if (this.closed) return of({ message: 'Closed today' });
return next.handle();
```

That makes a cache a few lines. The hard part is not the code but the **key**. Ask what the answer depends on:

- the URL **with** its query string;
- the user, if the answer is personal. A key without the user shows one person's data to another, which is one of the worst bugs a cache can have;
- the method: only cache `GET`.

And keep only successes: `tap` with a function sees only those.

Guards run before interceptors, so a cached answer is still protected by them. For real work there is `@nestjs/cache-manager`, whose `CacheInterceptor` uses the URL as its key, so personal routes need a key of your own there too. The cache below lives in one process; several instances need a shared one, such as Redis.

### interview
An interceptor can skip the handler by returning of with a cached value instead of calling next.handle. The critical part is the key: method, full URL, and the user when the answer is personal, otherwise users see each other's data. I cache only successful GETs with a short lifetime, and use Redis when the app has more than one instance.

### task
Finish `CacheInterceptor` with the `Map` in it. The user is in the `x-user` header:

- a second `GET` of the same URL by the same user within `ttlMs` gets the stored answer, and the handler doesn't run;
- another query string or another user is another entry;
- only `GET`s are cached, and only successes;
- after `ttlMs` the handler runs again.

### hints
1. Before you call the handler, look in the map. What has to be in the key so that two different answers never share it?
2. Let anything that isn't a GET pass straight through. Build the key from the user and the full url of the request. If there is an entry that hasn't expired, return it with of. Otherwise pipe handle through tap and store the value with its expiry time.

### why
The handler ran only when it had to, and Asha never saw Ravi's list. If you had built the key from the path only, the first check would have been green, and that is how this bug gets to production.

## step timeout
title: Stop waiting
kind: code
lang: typescript
check: script
minutes: 5

### concept
A slow dependency shouldn't keep the client waiting forever. `timeout` fails the stream when nothing arrived in time, and `catchError` turns that failure into the right HTTP answer:

```ts
return next.handle().pipe(
  catchError((error) => throwError(() => (isBusy(error) ? new ServiceUnavailableException() : error))),
);
```

`catchError` receives **every** error, so check which one it is and pass the others on unchanged. Swallowing them all is the usual mistake: a 404 turns into a timeout.

One limit you should say aloud: this ends the **waiting**, not the **work**. The query or the HTTP call goes on in the background and still uses its connection. To stop it, give the client its own timeout or an `AbortSignal`.

### interview
A timeout interceptor uses the RxJS timeout operator and catchError to turn a TimeoutError into a RequestTimeoutException, and passes other errors on unchanged. It only stops the client's wait; the work goes on, so the database and HTTP clients need their own timeouts or an abort signal.

### task
Finish `TimeoutInterceptor`: a handler that takes longer than `limitMs` (100 ms) is answered with **408** Request Timeout. Fast handlers and other errors must be as before: `GET /jobs/missing` stays a 404.

### hints
1. The first operator makes a slow stream fail. What does the client get for that failure if you do nothing more?
2. Pipe handle through timeout with the limit, then catchError. In it, check whether the error is RxJS's TimeoutError: if so throw a RequestTimeoutException, otherwise throw the same error again.

### why
Only the `TimeoutError` was translated. The 404 passed through `catchError` untouched, because you threw it again.
