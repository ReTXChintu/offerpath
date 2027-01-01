---
id: calls
title: Deadlines, retries and interceptors
order: 10
minutes: 34
interviewWeight: 3
topics: [grpc]
---

## step deadline
title: One deadline for the whole chain
kind: code
lang: javascript
check: script
minutes: 12

### concept
A gRPC call without a deadline waits **for ever**. That is the default, and it is how one slow service freezes ten others: their callers wait, their callers' callers wait, and all of them hold connections and memory.

A **deadline** is a moment ("until 12:00:02"), not a length. That matters in a chain:

```text
browser ── 2 s ──▶ gateway ──▶ orders ──▶ database
                     │
                     └───────▶ stock
```

When the gateway has used 1.5 seconds, orders has only half a second left. If orders started with its own fresh 2 seconds, it would work on an answer that nobody waits for. So the deadline is **handed on**, and so is a **cancel**. Then the whole chain stops as soon as the first caller gives up.

In grpc-js a handler does that with one option on its own calls: `parent: call`. The new call gets the deadline of its parent, or its own when that is earlier, and it is cancelled together with its parent.

Each side counts on its own clock: what travels is the remaining time, in the header `grpc-timeout`.

### interview
I set a deadline on every call, because without one gRPC waits for ever. The deadline travels with the request: each service passes the remaining time on to the next, and a cancel goes the same way, so nobody works for a caller who has already left. Calls that aren't essential get a shorter limit of their own and a fallback.

### task
Finish `gateway.js`.

- `call(client, method, request, { timeoutMs, parent })` returns a promise. It resolves with the reply, or rejects with the gRPC error. The call ends after `timeoutMs`, or earlier if the parent's deadline is earlier, and it is cancelled when the parent is.
- `GetPage` asks `orders` (`GetOrder`, at most **2000 ms**) and `stock` (`GetStock`, at most **300 ms**), both **at the same time** and with the same `id`.
  - The reply is `{ status, inStock, stockKnown }`.
  - The stock is nice to have: if that call fails for any reason, reply with `stockKnown: false` and `inStock: 0`.
  - Without the order there is no page: answer with the same `code` and `details` that `orders` gave you.

### hints
1. A unary client method takes the request, metadata, options and a callback. You may leave the metadata out. The options have both a `deadline` and a `parent`.
2. Start both calls before you wait for one of them. The stock call gets its own `catch`, which turns any error into a normal value.

## step interceptor
title: Who is calling?
kind: code
lang: javascript
check: script
minutes: 11

### concept
**Metadata** is gRPC's word for headers: short key-value pairs beside the message. Tokens, request ids and trace ids travel there. They don't belong in every `.proto` message.

An **interceptor** is middleware, and both sides have them:

- On the **client** it sees each call before it goes out. It can add metadata, measure, log.
- On the **server** it sees each call before the handler does. It can refuse it.

grpc-js builds both the same way: a function gets the next call and returns an intercepting call, with functions for the events it cares about.

```js
// client                                          // server
(options, nextCall) =>                             (method, call) =>
  new InterceptingCall(nextCall(options), {          new ServerInterceptingCall(call, {
    start(metadata, listener, next) {                  start(next) {
      metadata.set('x-request-id', id());                next({
      next(metadata, listener);                            onReceiveMetadata(metadata, pass) {
    },                                                       pass(metadata);
  })                                                       },
                                                         });
                                                       },
                                                     })
```

One server interceptor covers all methods, also the one that somebody adds next year, and also streams. That is the reason to check the token there: **closed by default**, with a short list of exceptions. The health check is one.

And never trust what a caller could have written himself. If your interceptor tells the handlers the user in `x-user`, a caller could send `x-user: admin`.

### interview
I check authentication in a server interceptor, so it covers every method, streaming ones too, and new methods are closed by default. The client has an interceptor that adds the current token to each call. The server interceptor removes identity headers that came from outside, before it sets its own. A missing token is UNAUTHENTICATED, a missing right is PERMISSION_DENIED.

### task
Write both interceptors.

- **client.js**, `attachToken(getToken)`: each call carries the metadata `authorization: Bearer <token>`. Tokens are renewed while the program runs, so ask `getToken()` for **every** call.
- **server.js**, `requireUser(verify, open)`:
  - `verify(token)` returns `{ id }`, or `null` for a bad token. No token or a bad one: `UNAUTHENTICATED`, and the handler never runs.
  - The handler finds the user's id in the metadata `x-user`. What a caller sent under that name never reaches it.
  - Methods in the list `open` (for example `/shop.v1.Orders/Ping`) need no token. They see no `x-user`.

### hints
1. On the server, `method.path` is the full name of the method with a slash in front, as in the list.
2. To refuse, send a status on the call you were given, and don't pass the metadata on.
3. `metadata.get` returns a list, and it is empty when the key isn't there.

## step retry
title: Retry, but only what may be repeated
kind: code
lang: javascript
check: script
minutes: 8

### concept
You don't have to write the retry loop yourself. A gRPC client reads a **service config**, a piece of JSON that says for each method how long it may take and what is tried again:

```json
{
  "methodConfig": [
    {
      "name": [{ "service": "blog.v1.Posts", "method": "GetPost" }],
      "timeout": "1s",
      "retryPolicy": {
        "maxAttempts": 3,
        "initialBackoff": "0.2s",
        "maxBackoff": "2s",
        "backoffMultiplier": 2,
        "retryableStatusCodes": ["UNAVAILABLE"]
      }
    },
    { "name": [{ "service": "blog.v1.Posts" }], "timeout": "3s" }
  ]
}
```

- A `name` with only a service covers all methods that have no entry of their own.
- `maxAttempts` counts the first try too, and is at most 5. grpc-js adds some jitter to the backoff.
- The `timeout` is for the whole call, **all attempts together**.
- A call is only repeated while nothing has come back. After the first message of a stream it is too late.

What may be repeated is a question for you, not for gRPC. Reading twice does no harm. Creating twice does, unless the request carries an idempotency key. `UNAVAILABLE` looks safe, but it also appears when the connection broke **after** the server had done the work.

Keep retries in **one** layer. Three attempts in each of three layers are 27 calls to a service that is already in trouble.

### interview
I configure retries in the service config, per method: only idempotent methods, only UNAVAILABLE, a few attempts with exponential backoff, and one timeout over all attempts. Methods that create something aren't retried, unless they carry an idempotency key. And only one layer retries, otherwise the attempts multiply.

### task
Write the `serviceConfig` for the service `shop.v1.Orders`:

- `GetOrder` and `ListOrders`: on `UNAVAILABLE`, at most **4 attempts** in total. Wait about 0.1 s before the second, then twice as long each time, never above 1 s. The whole call takes at most **2 seconds**.
- All other methods: **no retry**, at most **5 seconds**.

### hints
1. Two entries are enough. One entry can name several methods.
2. All durations are strings that end in `s`.

## step did-it-happen
title: Did it happen?
kind: predict
minutes: 3
answer: 3

### concept
A deadline tells you one thing: **you** stopped waiting. It says nothing about the other side. The request may have been lost on the way, it may be half done, or it may be finished and only the answer was late.

That is why `DEADLINE_EXCEEDED` is the most honest and the most annoying status of all. For a read you ask again. For a write you need a way to ask the same question twice without doing the work twice: an **idempotency key** in the request, which the server remembers together with its answer.

### interview
After DEADLINE_EXCEEDED on a write I don't know whether it happened. So write requests carry an idempotency key from the client. I retry with the same key, and the server returns the first result if it has done the work already.

### task
`CreateOrder` has a deadline of 2 seconds. The server needs 2.1 seconds today. Its handler doesn't look at `call.cancelled`. The client gets `DEADLINE_EXCEEDED`, and the code around it sends the same request again.

How many orders are there in the end?

### choices
1. None: both calls were cancelled
2. One: gRPC rolls back a call whose deadline has passed
3. One: gRPC recognises the second request as a copy of the first
4. Two, if the second call takes just as long

### why
The client's deadline doesn't stop a handler that is running. It finishes the work and only then finds out that nobody listens. gRPC knows nothing about your database, so it can't roll anything back, and it doesn't compare requests. Each attempt creates an order, and the customer sees an error message above two charges.
