The API returns **429 Too Many Requests** with a `Retry-After` header, so clients know when to come back.

Write `createTokenBucket({ capacity, refillPerSecond, now })` again (it starts full, refills continuously, never above capacity). This time `tryRemove(cost = 1)` returns an object:

- `{ allowed: true, retryAfterMs: 0 }` when it takes the tokens;
- `{ allowed: false, retryAfterMs }` otherwise, where `retryAfterMs` is how long until enough tokens are there, in whole ms, **rounded up**. A refused request takes nothing.
