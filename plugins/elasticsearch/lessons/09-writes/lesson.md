---
id: writes
title: Writing
order: 9
minutes: 23
interviewWeight: 3
topics: [elasticsearch, bulk api, refresh, near real time, optimistic concurrency]
---

## step near-real-time
title: Saved, but not found
kind: predict
minutes: 5
answer: 0

### concept
A write goes into a buffer in memory, and into a log on disk (the **translog**), so it isn't lost when the server crashes. Only a **refresh** turns the buffer into a new segment, and searches only look at segments. By default that happens once a second. So search is **near real time**.

Reading **by id** is different: `get` always sees the newest version.

You can influence it with `refresh` on a write:

| | |
|---|---|
| `false` (default) | answer at once, searchable within a second |
| `'wait_for'` | answer only when the next refresh has happened |
| `true` | force a refresh now. Each one makes a tiny segment; in a busy service this slows everything down |

For a big import, set the index's `refresh_interval` to `-1` and back afterwards: far fewer segments, much faster.

(If nobody has searched an index for 30 seconds, Elasticsearch stops refreshing it. The first search afterwards starts that again.)

### interview
Elasticsearch is near real time: a document is durable when the write is acknowledged, but searches see it only after the next refresh, by default within a second. A get by id sees it immediately. If a user must see their own change in a list, I use refresh wait_for on that write, not refresh true, because forced refreshes create many small segments.

### task
```js
await client.index({ index: 'products', id: 'new-1', document: { name: 'Footrest' } });

const found = await client.search({ index: 'products', query: { match: { name: 'footrest' } } });
const direct = await client.get({ index: 'products', id: 'new-1' });
```

The index existed before. What do the two reads give?

### choices
1. `found` has 0 hits, `direct` has the document.
2. `found` has 1 hit, `direct` has the document: `await` makes sure of that.
3. Both don't have it: the whole index is a second behind.
4. `found` has 0 hits, `direct` throws a 404.

### why
The `await` only waits until the write is stored safely. The search looks at segments, and there is no segment with the footrest yet. `get` also looks at what was written since the last refresh.

This is a common reason for tests that fail "sometimes": they search right after they write. In a test, use `refresh: 'wait_for'` or call `indices.refresh` once after the setup.

## step bulk
title: Bulk, and the errors inside
kind: code
lang: javascript
check: script
minutes: 10

### concept
One request per document is slow: most of the time goes into the network. The **bulk** API takes many actions in one request, as a list in which each action is followed by its document:

```js
const res = await client.bulk({
  operations: [
    { index: { _index: 'products', _id: 'kb-01' } },
    { name: 'Keyboard' },
    { delete: { _index: 'products', _id: 'old' } }, // no document here
  ],
});
```

**A bulk request succeeds even when documents fail.** The answer is 200, with `errors: true` and the details in `items`, in the same order as your actions. Many imports lose data because nobody looks.

Two kinds of errors:

- **429** (`es_rejected_execution_exception`): the server is busy. Wait and send **these items** again, with a growing pause.
- **400** (`document_parsing_exception`): the document doesn't fit the mapping. Sending it again changes nothing. Put it aside and report it.

Size: 5 to 15 MB for one request is a good start; often that is 500 to 5,000 documents. (The client has `client.helpers.bulk`, which does most of this for you. Here you write it once yourself.)

### interview
I index with the bulk API in batches of a few megabytes. A bulk response can be 200 and still contain failed items, so I check errors and go through the items. 429 means back-pressure: I retry only those items with exponential backoff. Mapping errors are permanent, so I log them or put them into a dead-letter store instead of retrying.

### task
Write `indexAll(client, products, { batchSize, sleep })` for the index `products`, with the `sku` as the id.

- Send batches of at most `batchSize` documents.
- Items with status **429** are sent again, and **only** those. Before each new try, `await sleep(ms)` with a pause that grows. After **5** tries in total, an item counts as failed.
- All other errors are final.
- Return `{ indexed, failed }`: the number of stored products, and a list of `{ sku, reason }`.

### hints
1. Write a function for one batch that returns what has to be tried again. The items of the answer are in the same order as your products.
2. Each item has its result under the name of the action. Decide with its status, not with the text of the error.
3. One bad document must not stop the others, and a busy server must not make you send what is already stored.

## step conflicts
title: Two people, one document
kind: code
lang: javascript
check: script
minutes: 8

### concept
Read, change, write back: between the read and the write, somebody else may have written. Your write then deletes their change. This is the **lost update** you know from databases.

Elasticsearch has no locks. It has **optimistic concurrency control**. Each document has a `_seq_no` and a `_primary_term`, and they change with every write. Send them along:

```js
await client.index({ index, id, document, if_seq_no: 42, if_primary_term: 1 });
```

If the document has been changed in the meantime, the answer is **409** (`version_conflict_engine_exception`), and nothing is written. Then you read again, apply your change to the **new** version and try once more.

Often you don't need it: `update` with a partial `doc` only touches its own fields, and `retry_on_conflict` lets the server do the loop. You need the numbers when the new value depends on the old one.

### interview
Elasticsearch uses optimistic concurrency control. When I read a document I keep its sequence number and primary term, and send them with the write. If somebody was faster, I get a 409, read again and repeat my change on the fresh version, with a limit for the number of tries. If I only set independent fields, a partial update with retry_on_conflict is enough.

### task
Write `addReview(client, sku, stars)`. A product in `products` has `{ reviews, rating }`: the number of reviews, and their average. One more review changes both.

- Calculate the new average from the old values, and save it. All other fields stay.
- No review may get lost when several are added at the same time. Try at most **10** times, then throw the conflict.
- Return the new `{ reviews, rating }`. An unknown product: throw the error as it comes.

### hints
1. The answer to a read has two numbers in it besides the document. They belong to exactly the version you calculated with.
2. Only one kind of error is a reason to start again. Everything else goes to the caller.
3. Starting again means from the beginning: the average you calculated before is based on an old version.
