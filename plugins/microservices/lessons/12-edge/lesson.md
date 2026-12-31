---
id: edge
title: The gateway, and seeing what happens
order: 12
minutes: 27
interviewWeight: 3
topics: [microservices, api gateway, authentication, rate limiting, correlation id, structured logging, observability, alerting]
---

## step gateway
title: Auth at the edge
kind: code
lang: javascript
check: script
minutes: 8

### concept
Clients should not know your services. They talk to one **API gateway**, which does what every request needs, once: TLS, checking the token, rate limits, a request id, and routing. Business rules stay out of it, or it becomes a new monolith that every team has to change.

After checking the token, the gateway tells the services **who** the user is, usually in headers such as `x-user-id`. That creates a famous hole: what if the **client** sends `x-user-id: admin` itself? A gateway that passes client headers on lets anybody become anybody. So it must **remove** every identity header that comes from outside, and then set its own.

Two more rules:

- **Authentication at the edge, authorization in the service.** The gateway knows that you are user 7. Only the order service knows whether order 17 belongs to user 7.
- Services must not be reachable around the gateway, and in a careful setup they don't trust the network either: mutual TLS, or a signed internal token instead of a plain header (**zero trust**).

### interview
The gateway terminates TLS, validates the token, applies rate limits, adds a request id and routes. It strips identity headers that come from the client and sets its own, otherwise anyone could send x-user-id. Authentication happens at the edge, but authorization stays in each service, because only the service knows who owns a resource. And services should verify the caller too, with mutual TLS or a signed internal token, rather than trusting the network.

### task
Write `createGateway({ net, verifyToken, routes })`. It returns an async function that takes `{ method, path, headers, body }` (header names are in lower case) and returns `{ status, body }`.

- `routes` maps a path prefix to a service, for example `{ '/orders': 'orders' }`. `/orders` and `/orders/17` go to `orders`; `/orders-export` does not. No match: **404**.
- The token is in `authorization: Bearer <token>`. `verifyToken(token)` resolves with `{ userId }` or rejects. No token, or a bad one: **401**, and no service is called.
- Forward `method`, `path`, `body` and the client's headers, but without `authorization` and without **anything that starts with `x-user-`**. Then set `x-user-id` to the verified user.
- Give each request a new `x-request-id`; one from the client is replaced.
- If the service answers with a 4xx, pass on its status and body. If it fails or doesn't answer: **502** with the body `{ error: 'bad gateway' }`.

### hints
1. Build the headers in two steps: first what is left of the client's, then your own on top. The other way round, the client wins.
2. A prefix matches when the path is exactly the prefix, or goes on with a slash.
3. An error of the network client has a status only when the service answered. Which statuses may the client see as they are?

## step shared-limit
title: One limit for all gateways
kind: code
lang: javascript
check: script
minutes: 6

### concept
A rate limit at the edge protects your services from one client that sends too much: a bug in a loop, a scraper, a stolen key. Count per **user or API key**. An IP address is a weak key: a whole office shares one, and an attacker has many.

With three gateways behind a load balancer, a counter in memory allows three times the limit. So the counter lives in a shared store, usually **Redis**, and that brings back an old friend: "read the counter, compare, write it back" is a race. Ten parallel requests all read 4, and all pass. Redis has an **atomic** increment (`INCR`): it adds one and returns the new value in one step, so everybody gets a different number.

The simplest shared limit is a **fixed window**: one counter per user and minute, which deletes itself afterwards. It allows up to twice the limit around the border of two windows. The sliding window and the token bucket fix that; you find them in the System design plugin.

Tell the client what to do: **429** with `Retry-After`.

And decide what happens when Redis is **down**. For a general limit, let requests through (**fail open**): the limiter must not take your API down. For login attempts you would rather refuse.

### interview
I limit per user or API key at the gateway, with the counter in Redis, because in-memory counters multiply with the number of instances. The increment must be atomic, since reading and then writing lets parallel requests slip through. Over the limit the client gets a 429 with Retry-After. If Redis is down I let normal traffic pass, because the limiter shouldn't cause an outage, but I would fail closed for login attempts.

### task
Write `allowRequest({ store }, userId, { limit, windowMs })`, called by several gateways at once. `store` works like Redis: `get(key)`, `set(key, value)`, `incr(key)` (adds 1, atomically, and resolves with the new number; a missing key counts as 0) and `pexpire(key, ms)` (deletes the key after that time).

- Windows are fixed: a new one starts whenever `Date.now()` passes a multiple of `windowMs`.
- The first `limit` requests of a user in a window: `{ allowed: true }`.
- After that: `{ allowed: false, retryAfter }`, with the **whole seconds** until the next window, rounded up.
- Counters must not stay in the store for ever.
- If the store fails: `{ allowed: true }`.

### hints
1. Put the number of the window into the key. Then a new window starts with a new key, and nothing has to be reset.
2. Count first, then compare the number you got back. There is nothing to read before.
3. The one who creates the counter can also say when it should disappear.

## step correlation-id
title: One id through every service
kind: code
lang: javascript
check: script
minutes: 9

### concept
A customer says "my order failed at 14:03". The request went through five services, each writing thousands of lines a minute. Without a shared id you can't find the lines that belong together.

So the edge gives each request a **correlation id** (or request id), and everybody

1. writes it in **every log line**,
2. passes it on with **every call** (a header) and **every message** (a property).

Nobody wants an extra argument in every function. Node has **`AsyncLocalStorage`** for that: `storage.run(value, fn)` makes `value` available to everything that `fn` starts, across `await`, timers and callbacks, and separately for each request. A global variable can't do this: while one request waits, the next one overwrites it.

It ends at the border of the process. Over the network and through a broker, the id only travels if you **write it into** the request or message, and **read it out** on the other side.

Logs should be **structured**: one JSON object per line, with an event name and fields, so that a tool can filter by `requestId`. Never log passwords, tokens or card numbers.

**OpenTelemetry** does all this for you, with trace ids in the standard header `traceparent`, and adds **spans**: how long each part took. It uses `AsyncLocalStorage` too. In real projects, use it. Here you build the core once.

### interview
Every request gets a correlation id at the edge. In Node I keep it in AsyncLocalStorage, so the logger and the HTTP client can add it without passing it through every function. It doesn't cross the network by itself: I send it as a header and as a message property, and the receiver restores it. Logs are structured JSON with that id. In practice I'd use OpenTelemetry, which also gives me spans with timings.

### task
The module keeps the id in a global variable, and in production the ids of parallel requests are mixed up. Fix and complete it:

- `runWithId(id, fn)`: run `fn` so that everything it starts sees `id`; return what `fn` returns;
- `log(write, event, fields)`: call `write` with one line of JSON containing `requestId`, `event` and the fields;
- `call(net, service, request)`: like `net.request(service, request)`, with the header `x-request-id` added (keep the other headers);
- `publish(channel, queue, data)`: send `data` as JSON to the queue, with the id as the message's `correlationId`;
- `onMessage(handler)`: return a function for `channel.consume` that runs `handler(data, msg)` with the id **from the message**.

### hints
1. Create one storage for the module. One function starts a context with a value, another reads the value of the current one.
2. The consumer doesn't inherit anything from the publisher. What did publish write into the message, and where does amqplib put it on arrival?

## step what-to-alert-on
title: What should wake you up?
kind: predict
minutes: 4
answer: 2

### concept
Three kinds of signals: **metrics** (numbers over time, cheap), **logs** (what exactly happened) and **traces** (where the time went). Metrics tell you *that* something is wrong, traces *where*, logs *why*.

For each service, watch the **four golden signals**: traffic, errors, latency (p95 or p99, never the average) and saturation (how full: pools, queues, lag).

An alert that wakes a person must be about something **users feel**, now, that a person **can do** something about. That is alerting on **symptoms**, not causes. High CPU with happy users is not an emergency. Everything else goes to a dashboard or a ticket. Teams that alert on everything soon ignore all alerts.

Teams often write the goal down as an **SLO**, such as "99.9% of checkouts succeed within 2 seconds, over 30 days", and alert when the allowed failures (the **error budget**) are used up too fast.

For messaging, watch the **age of the oldest message**, the consumer lag and the number of messages in dead-letter queues.

### interview
I alert on symptoms that users feel: the error rate and the p95 latency of the important flows, measured against an SLO, and for asynchronous work the age of the oldest message. Causes like CPU or one restarted container belong on a dashboard, because they often fix themselves. A message in a dead-letter queue makes a ticket. Every page should have an action, or people stop reading them.

### task
It is 3 at night. Which one of these should **wake somebody up**?

### choices
1. The CPU of one order service instance has been at 85% for 10 minutes.
2. One message has arrived in the dead-letter queue of the newsletter service.
3. 4% of the checkouts have failed in the last 10 minutes; normally it is 0.1%.
4. A container of the search service restarted once and is healthy again.

### why
Failing checkouts are a **symptom**: customers can't pay, right now, forty times as often as usual.

High CPU may simply mean that the machine is well used; if it hurts, the latency alert will say so. One dead newsletter message is a ticket for the morning. A container that restarted and is healthy is the system doing its job.
