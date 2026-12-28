---
id: rate-limiter
title: "Classic: a rate limiter"
order: 7
minutes: 16
interviewWeight: 3
topics: [system design, rate limiting, token bucket, sliding window, redis]
---

## concept
A rate limiter protects an API from abuse and from one client using everything: "at most 100 requests a minute per user". Requests over the limit get **429 Too Many Requests** with a `Retry-After` header. It usually sits in the API gateway or as middleware, keyed by user id, API key or IP, with the counters in Redis so every server sees the same numbers.

## step token-bucket
title: Token bucket
kind: code
lang: javascript
check: script
minutes: 6

### concept
The **token bucket** is the most used algorithm (AWS API Gateway and Stripe describe theirs this way):

- a bucket holds at most `capacity` tokens and starts full;
- tokens drip in at a steady `refillPerSecond`, but never above `capacity`;
- each request takes a token; with no token left, it is refused.

It allows **short bursts** (up to the capacity) while keeping the **average** rate. You don't need a timer: when a request comes, work out how many tokens dripped in since the last time from the elapsed time.

The clock is **injected** (`now()`), so tests can move time without waiting. Do the same in real code: it makes time-based logic testable.

### interview
I'd use a token bucket: each client has a bucket with a capacity and a refill rate, and each request takes a token. It allows short bursts up to the capacity but keeps the average rate. I compute the refill lazily from the elapsed time on each request, so there's no timer, and the state is just two numbers per client, which fits in Redis.

### task
Write `createTokenBucket({ capacity, refillPerSecond, now })`. `now()` returns the time in ms. Return `{ tryRemove(cost = 1) }`:

- the bucket starts **full**;
- before each attempt, add the tokens that dripped in since the last attempt (fractions count), but never go above `capacity`;
- if at least `cost` tokens are there, take them and return `true`; otherwise take nothing and return `false`.

### hints
1. Keep two numbers in the closure: the tokens and the time you last refilled.
2. Elapsed milliseconds times refillPerSecond divided by 1,000 is the number of new tokens. Add them, then cap at capacity with the Math function that picks the smaller value.
3. A refused request must not take tokens. A long quiet time fills the bucket only up to capacity, so a client cannot save up a huge burst.

## step sliding-window
title: Sliding window log
kind: code
lang: javascript
check: script
minutes: 6

### concept
A **fixed window** counter ("100 per calendar minute") is easy, but it lets a client send 100 requests at 10:00:59 and 100 more at 10:01:00: **200 in two seconds**.

A **sliding window log** keeps the time of each allowed request and counts only those in the **last** `windowMs`. No edge burst, but it stores one timestamp per request (in Redis, a sorted set per user: `ZREMRANGEBYSCORE` the old ones, `ZCARD`, `ZADD`).

The **sliding window counter** is the cheap middle way: two fixed counters, the current and the previous window, weighted by how much of the previous window still overlaps. It is approximate but needs only two numbers.

### interview
A fixed window allows double the limit at the window edge. A sliding window log fixes that by keeping each request's timestamp and counting only the last window, at the cost of memory per request; in Redis that's a sorted set per user. When memory matters I use a sliding window counter, which weights the previous window's count and is a good approximation.

### task
Write `createLimiter({ limit, windowMs, now })`, returning `{ allow(userId) }`:

- `allow` returns `true` when the user made fewer than `limit` **allowed** requests in the last `windowMs` (a request exactly `windowMs` ago no longer counts), and records this one; otherwise `false`;
- refused requests are not recorded;
- each user has their own window;
- forget timestamps that are out of the window, so memory doesn't grow forever.

The starter is a fixed window; the checks send a burst at the window edge.

### hints
1. Keep a Map from user id to a list of the times of their allowed requests.
2. On each call, first drop the times that are windowMs or more in the past, then compare how many are left with the limit.
3. Only push the current time when you allow the request.

## step distributed-limit
title: Ten servers, one limit
kind: predict
minutes: 2
answer: 2

### concept
A limiter that keeps its counters **in each server's memory** only works with one server. Behind a load balancer, each server sees only part of a user's traffic.

### interview
With many API servers the counters must be shared, so I keep them in Redis and update them atomically, with INCR and EXPIRE for a simple window or a small Lua script for a token bucket, so two servers can't both take the last token. If Redis is down I'd usually fail open for normal endpoints but fail closed for sensitive ones like login.

### task
The limit is 100 requests a minute per user. The API runs on 10 servers behind a load balancer, and each server keeps its own in-memory limiter. What happens, and what is the fix?

### choices
1. It works: the load balancer sends a user always to the same server.
2. Users get 10 requests a minute, so raise the limit to 1,000.
3. A user can make about 1,000 requests a minute (100 on each server); keep the counters in a shared store like Redis and update them atomically.
4. Users get exactly 100, because the servers share memory.

### why
Each server counts only what it sees, so the real limit becomes about 100 × 10. Sticky sessions are not guaranteed and break when servers are added or removed. A shared Redis counter with atomic operations (INCR, or a Lua script so the read and the write happen together) gives one limit for the whole fleet.
