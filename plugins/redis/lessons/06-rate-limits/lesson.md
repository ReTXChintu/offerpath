---
id: rate-limits
title: Rate limiting
order: 6
minutes: 28
interviewWeight: 3
topics: [redis, rate limiting, fixed window, sliding window, token bucket, lua]
---

## step fixed-window
title: Fixed window
kind: code
lang: javascript
check: script
minutes: 8

### concept
"At most 100 requests per minute and user." With several API servers the count must be in one shared place, and Redis is the usual one.

The simplest way is the **fixed window**: one counter per user and minute. The number of the window is part of the key: `now` divided by the window's length, rounded down. Each request does an `INCR`; over the limit means no. The key expires by itself.

The classic bug is `INCR`, then `EXPIRE` in a second call. If the process dies in between, the counter never expires. With one key per user (without the window's number in the name) that user is **locked out for ever**. Send both in one `MULTI`, or in a script.

The weakness is the **edge**: 100 requests at 12:00:59 and 100 more at 12:01:00 are all allowed. That is 200 in two seconds. Often that is acceptable, and then this is the best choice, because it is cheap and simple.

Tell the client what happens: status `429`, with a `Retry-After` header.

### interview
A fixed window is one INCR per user and minute, with an expiry on the key, sent together so that a crash can't leave a counter without one. It's cheap and easy to explain. Its weakness is the edge between two windows, where a client can get twice the limit in a short time. Then I'd use a sliding window or a token bucket.

### task
Write `hit(redis, userId, { limit, windowMs, now })`. It counts one request and returns

- `allowed`: whether this request is within the limit;
- `remaining`: how many more are allowed in this window, never below 0;
- `retryAfterMs`: 0 when it is allowed, otherwise the time until the next window begins.

`now` is the time in milliseconds; the windows start at multiples of `windowMs`. All keys begin with `rate:<userId>:`. There must be **no** moment at which a key has no expiry.

(You get `now` as an argument so that the checks don't have to wait. In a real service the time of the Redis server is best, because the clocks of your servers differ.)

### hints
1. The number of the window comes from dividing the time by the length of a window. When it is part of the key, a new window starts with a new counter.
2. Counting and setting the expiry must reach the server together.
3. The start of the next window is easy to compute from the window's number. The difference to now is the waiting time.

## step sliding-window
title: Sliding window
kind: code
lang: javascript
check: script
minutes: 10

### concept
A **sliding window** has no edge: at any moment it looks back exactly one minute. The precise way keeps a **log**: a sorted set per user, with one member per request and its time as the score.

For each request:

1. remove everything that is older than the window (`ZREMRANGEBYSCORE`);
2. count what is left (`ZCARD`);
3. if there is room, add this request.

"Count, then add" is a check and a change again, so 50 requests at once would all see room. It belongs in a Lua script.

The price is memory: one entry per request. With a limit of 100 that is nothing; with 100,000 it hurts. Then a **sliding window counter** is used: two fixed windows, where the previous one counts in part (at 30% into this minute, 70% of the last minute's count). It is almost as good, with two numbers per user.

Decide what a refused request does. If you record it too, a client that keeps trying stays blocked for ever. Here refused requests are **not** recorded.

### interview
For an exact limit I keep a sorted set of request times per user: drop what is older than the window, count, and add if there is room, all in one Lua script so that parallel requests can't slip through. It costs one entry per request. For high limits I'd use a sliding window counter, which weighs the previous window and needs only two numbers.

### task
Write `allow(redis, userId, { limit, windowMs, now })`. It returns `true` and records the request when fewer than `limit` requests were allowed in the last `windowMs` milliseconds; otherwise `false`.

- A request that is exactly `windowMs` old doesn't count any more.
- It is right when many requests come at the same millisecond, on several servers.
- Refused requests are not recorded, and the key of a user who went away disappears.

The starter has the right steps, but not the right moment.

### hints
1. The three commands are there already. What can other requests do between the count and the add?
2. Move all of it into one script. It gets the key, and as arguments the time, the window, the limit and a name for the new entry.
3. A sorted set holds each member once. Two requests at the same millisecond need different names, so the time alone is not enough.

## step token-bucket
title: Token bucket
kind: code
lang: javascript
check: script
minutes: 10

### concept
A **token bucket** allows short bursts and still limits the average. Each user has a bucket with room for, say, 10 tokens. It fills by 2 tokens per second. A request takes one token; no token, no request.

So a user who was away can send 10 at once, and after that 2 per second. That fits how people and apps behave, and many public APIs work like this.

You don't need a timer that fills the buckets. Store two numbers, **how many tokens** there were and **when** that was, and compute the rest on the next request:

tokens now = the smaller of *capacity* and *tokens then + seconds since × rate*

Two numbers per user, whatever the limit. But again read, compute and write must be one step, so it is a script.

Details that bite: a Lua number is **cut to a whole number** when a script returns it, so return a fraction as text; and the clocks of two servers differ, so the time can seem to go **backwards** by a few milliseconds. That must not take tokens away.

### interview
A token bucket allows bursts up to its capacity and refills at a steady rate. I store only the token count and the time of the last change, and compute the refill on each request, inside a Lua script so that it's atomic. It needs two numbers per user, and it's what I'd choose for a public API, because it's kind to short bursts.

### task
Finish the script in `take(redis, userId, { capacity, refillPerSecond, now })`. The bucket is the hash `bucket:<userId>` with the fields `tokens` and `at` (the time in ms).

- A new user starts with a **full** bucket. It never holds more than `capacity`.
- A request takes one token and is allowed if at least one whole token is there.
- It returns `{ allowed, retryAfterMs }`: 0 when allowed, otherwise the time until there is a whole token again, rounded up.
- A `now` that is a little **older** than the stored time changes nothing for the worse.
- The bucket of a user who went away disappears some time after it would be full again.

### hints
1. Read both fields. A missing one means: a full bucket, now. Everything you read is text or false.
2. The seconds that have passed can be negative when the clocks differ. Treat that as zero, and keep the later of the two times.
3. When there isn't a whole token, the missing part divided by the rate is the waiting time in seconds.
4. The time until an empty bucket is full is the capacity divided by the rate. The key should live at least that long.
