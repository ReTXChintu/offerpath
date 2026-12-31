---
id: atomic
title: "All or nothing: MULTI, WATCH, Lua"
order: 4
minutes: 24
interviewWeight: 3
topics: [redis, transactions, multi, watch, lua scripts, race conditions]
---

## step no-rollback
title: MULTI has no rollback
kind: predict
minutes: 4
answer: 1

### concept
`MULTI` … `EXEC` collects commands and runs them **as one block**: no command of another client comes in between, and if your process dies before `EXEC`, nothing runs.

It is not a SQL transaction:

- there is **no rollback**. A command that fails while the block runs doesn't stop the others, and doesn't undo them;
- you can't **use an answer** inside the block. All answers come together at the end.

Only a mistake Redis sees while collecting (an unknown command, a wrong number of arguments) cancels the whole block.

In `ioredis`, `multi().…exec()` gives an array of `[error, value]`, like a pipeline, and doesn't throw when a single command failed.

### interview
MULTI and EXEC run a group of commands without anything in between, but there is no rollback: if one fails at run time, the others still count. I also can't read a value inside and decide on it. For "check, then change" I use WATCH with a retry, or a Lua script.

### task
`balance` holds the text `100`, and `history` holds a plain **string** by mistake, not a list.

```js
await redis
  .multi()
  .decrby('balance', 30)
  .lpush('history', 'paid 30')   // WRONGTYPE: not a list
  .exec();
```

What is in `balance` afterwards, and does the `await` throw?

### choices
1. 100, and it throws: the failed command rolls everything back.
2. 70, and it doesn't throw: the error is only inside the result array.
3. 70, and it throws the WRONGTYPE error.
4. 100, and it doesn't throw: Redis checks the types before it starts.

### why
The `DECRBY` ran and stays. The `LPUSH` failed **at run time**, and Redis has no rollback. `exec()` resolves with `[[null, 70], [WRONGTYPE error, null]]`, so code that doesn't look at the errors never learns that the history is missing.

A Lua script has no rollback either: what it wrote before an error stays. So **check everything first, then write**.

## step watch
title: Move credits with WATCH
kind: code
lang: javascript
check: script
minutes: 10

### concept
"Take 30 credits, but only if there are at least 30" is a check and a change. Between the two, another request can spend the same credits.

`WATCH` is **optimistic locking**: you say which keys you are about to rely on, read them, and send your `MULTI` block. If anybody changed one of those keys since the `WATCH`, `EXEC` does **nothing** and answers `null`. Then you start again from the reading.

Two rules:

- the watch belongs to the **connection**. If requests share one client, their `WATCH`, `MULTI` and `EXEC` mix, and one request's `EXEC` ends the watch of another. Take a connection of its own (`redis.duplicate()`, or a small pool), and close it in the end;
- it needs a **retry loop**. When many clients want the same key, most of them have to try several times; then a Lua script is the better tool.

### interview
WATCH is optimistic locking: I watch the keys, read, and send a MULTI. If a watched key changed in between, EXEC returns null and I try again. The watch belongs to the connection, so I use a dedicated one, not the shared client. Under heavy contention I'd rather use a Lua script, which needs no retry.

### task
Fix `transfer(redis, from, to, amount)`. A user's credits are a number in `credits:<user>`; a missing key means 0.

- It moves the credits and returns `true`, or returns `false` and changes nothing when `from` doesn't have enough.
- Many transfers run at the same time through the same `redis` client. No balance may ever go below 0, and no credits may appear or vanish.
- It leaves no connection open.

The usual way is WATCH with a retry. (A script would be right too; the next step is about those.)

### hints
1. Start with a connection that nobody else uses. The `redis` you get can make a copy of itself, and it has to be closed whatever happens.
2. Inside a loop: watch, read, decide. If there isn't enough, give up; otherwise send both changes as one block.
3. The answer of the block tells you whether it ran. When it is null, somebody was faster: go round again and read the new number.

## step lua-stock
title: Reserve an order with Lua
kind: code
lang: javascript
check: script
minutes: 10

### concept
A **Lua script** runs on the server, as **one** command. It can read, decide and write, and nothing comes in between. One round trip, no retry loop.

```js
await redis.eval(script, 1, 'credits:asha', 30);
// in Lua: KEYS[1] is 'credits:asha', ARGV[1] is '30'
```

What to know:

- the number after the script says how many of the arguments are **keys**. Name every key there: a cluster needs that to find the right server;
- arguments are **text**: `tonumber(ARGV[1])`. Lua counts from **1**. A missing key gives `false`, not nil;
- a number you return is **cut to a whole number**; return text for a fraction;
- keep it **short**. While it runs, every other client waits;
- nothing is rolled back after an error, so check first, then write.

`EVALSHA` sends only the script's hash. In `ioredis`, `redis.defineCommand('reserve', { lua })` gives you a method that does this and sends the full script when the server doesn't know it yet. (Redis 7 also has **functions**, scripts that are stored on the server.)

### interview
When I have to read, decide and write as one step, I use a Lua script. It runs atomically on the server in one round trip, so there's no race and no retry loop. I keep it short because it blocks everybody else, pass all keys through KEYS so that it works in a cluster, and check everything before the first write, because there's no rollback.

### task
An order has several items. The stock of a product is a number in `stock:<sku>`; a missing key means 0.

Write `reserve(redis, items)` for `items` like `[{ sku: 'mug', quantity: 2 }, { sku: 'tea', quantity: 1 }]`:

- if **all** items are in stock, take them all off and return `{ ok: true, missing: [] }`;
- otherwise change **nothing** and return `{ ok: false, missing: ['tea'] }`, with the skus of which there isn't enough, in the order of the items.

Everything in one round trip, and right when many orders come at once.

### hints
1. The keys are the stock keys, the other arguments are the quantities in the same order. So a key and its quantity have the same position.
2. Use two loops in the script. The first only looks, and collects what is missing. The second only writes, and runs when nothing is missing.
3. The script can return the list of positions that are missing. Turn those into skus in JavaScript, and remember where Lua starts to count.
