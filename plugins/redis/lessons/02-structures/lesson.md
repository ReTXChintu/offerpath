---
id: structures
title: The right structure for the job
order: 2
minutes: 34
interviewWeight: 3
topics: [redis, hash, list, set, sorted set, leaderboard, session]
---

## step session
title: "Hash: a session"
kind: code
lang: javascript
check: script
minutes: 7

### concept
A **hash** is a small record: fields and values under one key. Its strength is that you change **one field** without touching the others.

The other way is one JSON string per session. To change one field you read everything, change it and write everything back. Two requests of the same user do that at the same time, and one change disappears. JSON is fine for data you always read and write as a whole; a hash is better when parts change on their own.

`HSET` writes one or many fields, `HGETALL` reads the record, and `HINCRBY` adds to a number inside it, atomically. All values are **text**: `true` comes back as `"true"`.

The expiry belongs to the **whole key**, not to a field. (Valkey 9 and Redis 7.4 can expire single fields.) A **sliding** session sets it again on every use, so only an unused session ends.

### interview
I keep a session as a hash, because I can change one field, such as the cart count, without rewriting the rest. With one JSON string, two requests of the same user would overwrite each other's change. The expiry is on the whole key, and I renew it on each request for a sliding session.

### task
A session lives under `session:<id>` as a hash.

- `startSession(redis, id, user)` stores the fields `userId` and `name` of `user`, and `cartItems` with the value 0. The session ends after **30 minutes**.
- `addToCart(redis, id, quantity)` adds to `cartItems`, starts the 30 minutes again and returns the new number. Requests can come at the same time.
- `readSession(redis, id)` returns `{ userId, name, cartItems }` with `cartItems` as a number, or `null` when there is no such session.

### hints
1. The starter keeps everything in one string. What happens to the first of two changes made at the same time?
2. Hashes have their own command to add to a number in one field, and it answers with the new value.
3. Asking for the fields of a missing hash gives an empty object, not null.

## step recent-items
title: "List: recently viewed"
kind: code
lang: javascript
check: script
minutes: 6

### concept
A **list** is a row of values with two ends. Adding or taking at an end is fast however long the list is; looking for something in the middle walks through it.

- `LPUSH` adds in front, `RPUSH` at the back;
- `LRANGE key 0 9` reads the first ten, and `-1` means the last one;
- `LREM key 0 value` removes every copy of a value;
- `LTRIM key 0 9` keeps the first ten and drops the rest.

"The newest ten" is push, then trim. The trim matters: without it the list grows for ever, and memory is what Redis runs out of first.

`BLPOP` waits until something arrives: a simple queue. BullMQ's own waiting list is a Redis list too.

### interview
For recently viewed items I use a list: remove the old copy, push in front, trim to ten, in one transaction. The trim keeps the memory of each user bounded. Lists are fast at both ends, and they are also what simple queues are built on.

### task
Fix `addRecent(redis, userId, productId)`: it remembers what a user looked at, in the list `recent:<userId>`.

- The newest product comes **first**.
- At most **10** products are kept.
- A product appears only **once**: looking at it again moves it to the front.

`readRecent(redis, userId)` is right already.

### hints
1. Three things happen: an old copy goes, the new one comes in front, and the end is cut off.
2. The order of the three matters: think about what a trim does if it comes before the push.
3. Send the three together, so that another request can't see the list half done.

## step tags
title: "Sets: articles with all these tags"
kind: code
lang: javascript
check: script
minutes: 6

### concept
A **set** holds each value **once**, in no order. Adding a value that is there already changes nothing, so it is a natural "have I seen this?". `SISMEMBER` answers that question in constant time.

Sets can be **combined on the server**: `SINTER` (in all of them), `SUNION` (in any of them), `SDIFF` (in the first but not in the others). That saves you from fetching two large sets to compare them in Node.

An index made of sets works in both directions: `tag:redis` holds the ids of the articles, and `article:7:tags` the tags of one article. You need the second to clean up the first when the tags change. Redis doesn't keep an index in step for you, as a SQL database does.

For counting many unique things, such as daily visitors, a `HyperLogLog` (`PFADD`, `PFCOUNT`) needs about 12 KB, however many there are, and is about 1% off.

### interview
I use sets for membership and for simple indexes, one set of article ids per tag, and I let SINTER find the articles with all the tags on the server. Redis doesn't maintain such an index for me, so I also keep the tags per article, to remove the old entries when they change. For approximate unique counts I'd use a HyperLogLog.

### task
Articles have tags. Keep two kinds of sets: `tag:<name>` with article ids, and `article:<id>:tags` with the tags of one article.

- `setTags(redis, id, tags)` gives an article exactly these tags. Tags it had before and has no longer must be cleaned up **on both sides**.
- `findByTags(redis, tags)` returns the ids of the articles that have **all** the tags, sorted from small to large, as text. The server does the comparing.

### hints
1. The starter only adds. Before you write the new tags, read which ones the article has now, so you know which sets to take it out of.
2. For the search one command takes several sets and answers with what is in all of them.
3. The answer of a set has no order, so the sorting happens in your code. The ids are text.

## step leaderboard
title: "Sorted set: a leaderboard"
kind: code
lang: javascript
check: script
minutes: 7

### concept
A **sorted set** holds each member once, with a **score**, and keeps them **sorted by score** all the time. Adding, changing a score and finding a rank each cost O(log n): in a set of a million players that is about 20 steps, not a million.

- `ZADD` sets a score, `ZINCRBY` adds to it;
- `ZRANGE key 0 2 REV WITHSCORES` gives the top three with their scores;
- `ZREVRANK` gives a member's place from the top, counting from **0**;
- equal scores are ordered by the member's name.

In SQL "what is my rank?" counts all rows with a better score, on every request. Here it is one cheap command.

The same structure serves whenever something must stay **ordered by a number**: a time (work that is due, a sliding window), a priority or a price.

### interview
A leaderboard is a sorted set: ZINCRBY adds points, ZRANGE with REV gives the top ten, and ZREVRANK gives a player's place in O(log n). Doing that in SQL means counting all better rows on each request. The score can also be a timestamp, which makes sorted sets useful for delayed jobs and sliding windows.

### task
The leaderboard is the sorted set `leaderboard`.

- `addPoints(redis, player, points)` adds points to a player's total.
- `topPlayers(redis, count)` returns the best `count` players as `[{ player, points }]`, best first, with `points` as a number.
- `placeOf(redis, player)` returns the player's place, where **1** is the best, or `null` for a player who isn't on the board.

It must not read the whole board to answer.

### hints
1. There is a command that adds to a score and creates the member when it is new.
2. The answer with scores is one flat list: a name, its score, the next name, its score. Walk through it in steps of two.
3. The rank counts from 0, and a missing player gives null. Be careful: 0 is a real rank and also a falsy value.

## step due-work
title: "Sorted set: work that is due"
kind: code
lang: javascript
check: script
minutes: 8

### concept
"Send this reminder at 18:00" is a sorted set too: the member is the work, the **score is the time** it is due. Every worker asks from time to time: what has a score up to now? BullMQ keeps its delayed jobs exactly like this.

The hard part is not the asking, it is that **several workers ask at the same moment** and get the same answer. Reading is not taking. Two good ways to take something exactly once:

- **let the removal decide**: `ZREM` answers how many members it removed. Whoever gets 1 owns the work; whoever gets 0 was too late;
- do the search and the removal in one **Lua script** (lesson 4).

`ZPOPMIN` is atomic as well, but it takes the lowest score even when that is still in the future.

After the removal the work exists only in the worker's memory. If the worker dies, the work is lost. Real queues therefore keep a list of what is in progress (lessons 8 and 12).

### interview
I store delayed work in a sorted set with the due time as the score, and workers ask for everything with a score up to now. Reading isn't taking, so I claim each item with ZREM: only the worker that gets a 1 back may do it. That's in essence how BullMQ handles delayed jobs, plus a list of active jobs, so a crash doesn't lose them.

### task
The set is `reminders`, the times are milliseconds since 1970.

- `schedule(redis, id, dueAt)` plans a reminder. Planning the same id again moves it.
- `takeDue(redis, now, limit)` returns the ids that are due at `now`, the oldest first, at most `limit`, and takes them out. When several workers call it at the same moment, each id goes to exactly **one** of them.

The starter can hand out the same reminder twice.

### hints
1. The reading is right. The question is who may keep an id that two workers have both read.
2. Look at what the removing command answers. It tells you whether it was you who removed it.
3. Remove the ids one by one, but send the removals together, and keep only those for which the answer was 1.
