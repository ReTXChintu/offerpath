A long job must renew its lock while it works. The lock is `lock:<name>`, and its value is the token of the holder.

Write `renew(redis, name, token, ttlMs)`:

- when the lock is still yours, it lives for `ttlMs` milliseconds from now on, and the function returns `true`;
- when it has run out, or belongs to somebody else, it returns `false`. It doesn't touch their lock, and it does **not** take the lock again.

There must be no moment between the look and the change.
