---
id: paging
title: Paging
order: 7
minutes: 14
interviewWeight: 2
topics: [elasticsearch, search_after, point in time, track_total_hits]
---

## step deep-paging
title: Page 1,001
kind: predict
minutes: 5
answer: 1

### concept
`from` and `size` are the simple way: `from: 20, size: 10` is page 3. It is fine for the first pages.

But think of what the shards do. Nobody knows in advance which shard holds hit number 10,000. So for `from: 10000, size: 10`, **each** shard has to find and send its best 10,010, and the coordinating node sorts them all to throw nearly everything away. The cost grows with the page number, for memory and for time. That is the same disease as `OFFSET` in SQL, multiplied by the number of shards.

Therefore there is a limit, `index.max_result_window`: `from + size` may be at most **10,000**.

The total has a limit of its own: by default hits are counted exactly only up to 10,000. Then `total` says `{ value: 10000, relation: 'gte' }`, "at least 10,000". `track_total_hits: true` counts all of them and makes the search slower.

### interview
From and size are fine for the first pages, but each shard has to produce all hits up to that page, so deep pages are expensive, and Elasticsearch stops at 10,000. For endless scrolling or an export I use search_after with a unique tie breaker, and a point in time if the data must not move underneath. And I ask whether anybody really needs page 1,001.

### task
A shop has 250,000 products. The list shows 10 per page, and the page number comes from the address. A crawler opens page 1,001, so the code sends `from: 10000, size: 10`.

What happens?

### choices
1. The page comes, only slower than the first one.
2. A 400 error: the result window is too large.
3. An empty list, because only 10,000 hits are counted.
4. The last page comes, page 1,000.

### why
`from + size` is 10,010 and above the limit, so the search fails with `Result window is too large, from + size must be less than or equal to: [10000]`. In the client, that is an exception, and the crawler sees your error page.

Raising the limit only moves the problem, and it costs memory on every shard. Better: limit the page numbers in the user interface ("please refine your search"), or go on from the last hit with `search_after`. That is the next step.

## step export
title: Export everything, exactly once
kind: code
lang: javascript
check: script
minutes: 9

### concept
`search_after` is keyset pagination: "give me the next 1,000 **after this one**". Each hit has a `sort` array with its sort values. You send the one of the **last** hit with the next request. No page costs more than the first.

Two hits with the same sort value would be a problem: the second one can get lost at the edge of a page. So the sort needs a unique field at the end as a **tie breaker**.

And while you read, others write. New, changed and deleted documents move the pages. A **point in time** (PIT) freezes the view:

```js
const { id } = await client.openPointInTime({ index: 'events', keep_alive: '1m' });
await client.search({ pit: { id, keep_alive: '1m' }, size: 1000, sort: […] }); // no index here!
await client.closePointInTime({ id });
```

With a PIT, Elasticsearch adds the tie breaker itself (`_shard_doc`), and the `sort` array of each hit has one more value. Pass the whole array on: without that last value there is no tie breaker, and documents get lost without an error. Each answer may contain a new `pit_id`; use the latest one. `keep_alive` is the time until the **next** request, not for the whole export.

Close it at the end, also when something went wrong: an open PIT keeps old segments on the disk.

The older **scroll** API does the same and is no longer recommended for this.

### interview
For an export I open a point in time, so I see one consistent state while others write. Then I page with search_after, always passing the sort values of the last hit, and close the point in time in a finally block. It is keyset pagination, so every page costs the same.

### task
Write `exportAll(client, onBatch)`. It reads **all** documents of the index `events`, oldest `created` first, and calls `await onBatch(docs)` with the sources, at most **500** at a time. It returns how many documents there were.

- Every document that is there at the start arrives exactly once, also when others add, change or delete documents meanwhile. Later documents don't arrive.
- Afterwards, the point in time is closed, also when `onBatch` throws. The error still reaches the caller.

### hints
1. Write the loop first: search, hand over, remember something from the last hit, go on until a page is empty.
2. Many events have the same moment of creation. What do you have to pass on so that none of them is skipped?
3. Cleaning up must happen on both ways out of the function, the good one and the bad one. The language has a keyword for that.
