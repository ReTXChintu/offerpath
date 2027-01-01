---
id: sync
title: Keeping it in step with the database
order: 10
minutes: 18
interviewWeight: 3
topics: [elasticsearch, dual writes, outbox pattern, change data capture, external versioning]
---

## step dual-writes
title: Save here, save there
kind: predict
minutes: 6
answer: 2

### concept
The search index is a copy, and somebody must carry each change over. The obvious way is the **dual write**:

```js
await db.saveProduct(product);
await client.index({ index: 'products', id: product.sku, document: product });
```

It works on the laptop. In production, one of the two fails sometimes, and there is no transaction around both. Better ways:

- **Outbox.** In the same database transaction as the change, write a row "product 7 changed" into a table. A worker reads the table and updates the index. Nothing is lost, because the row is there or the change didn't happen.
- **Change data capture.** Read the database's own log: change streams in MongoDB, logical replication in PostgreSQL, often with Debezium and Kafka. No change to the application's code.
- **Polling** by `updated_at`: simple, but it misses deletes and needs care with long transactions.

All three are **eventually consistent** and deliver *at least once*. So the worker must cope with duplicates and with a wrong order.

Besides, keep a job that compares counts and samples, and be able to rebuild the whole index from the database at any time.

### interview
I don't write to the database and to Elasticsearch from the same request handler, because one of them can fail and then they differ for ever. I use an outbox table in the same transaction, or change streams, and a worker that updates the index in bulk. It is at least once, so indexing has to be idempotent: the database id as the document id, and a version so that an old event can't overwrite a newer one.

### task
The code above runs in an API. Which of these problems repairs itself **without** any further work?

### choices
1. The process is stopped after the first line, before the second.
2. Elasticsearch is down for ten minutes. The code catches the error and logs it, so that customers can go on working.
3. The index request succeeds, but a search right after it doesn't show the product.
4. Two requests change the same product at once. The database gets A, then B; the index gets B, then A.

### why
Number 3 is only the refresh: a second later, the product is there.

The others stay wrong until somebody changes the product again. In 1 and 2 the index never hears of the change; a log line doesn't index anything. In 4 both writes succeed, and the index still ends with the older version, because nothing ties the order of the two systems together. Nobody sees an error, and a customer finds a product at last week's price.

## step outbox
title: A worker for the outbox
kind: code
lang: javascript
check: script
minutes: 12

### concept
The worker reads rows from the outbox and sends them as one bulk request. Three questions decide whether it is right:

**What if an old event comes late?** Two workers, a retry, a slow network: event 4 can arrive after event 5. Give each event the **version** of the row in the database, and let Elasticsearch compare:

```js
{ index: { _index, _id, version: 5, version_type: 'external' } }
{ delete: { _index, _id, version: 6, version_type: 'external' } }
```

With `external`, a write only counts when its version is **higher** than the stored one. Otherwise that item gets a 409. Here, a 409 is good news: the index already knows something newer.

(For deleted documents, Elasticsearch remembers the version for 60 seconds only, `index.gc_deletes`. Very late events after a delete need a mark in the document instead.)

**When is a row done?** Only after Elasticsearch has answered for exactly this row. Mark it before, and a crash loses it. Mark it after, and a crash repeats it, which the version makes harmless.

**What about a row that is refused?** With 429 or a broken connection: leave it, the next round takes it again. With a mapping error it would block or repeat for ever, so put it aside and report it.

### interview
The worker reads a batch from the outbox, sends a bulk request with external versions taken from the database row, and marks rows as done only after the response. A version conflict means that the index already has a newer state, so it counts as done. 429 stays in the table for the next round, and permanent errors go to a dead-letter place with an alert.

### task
Write `syncOnce(client, db)`, one round of the worker. The index is `products`.

- `await db.pending()` gives up to 100 rows, oldest first: `{ id, sku, version, product }`. `product` is the whole new document, or `null` when the product was deleted.
- `await db.done(ids)` marks rows as finished. `await db.park(id, reason)` puts one row aside for a person.
- Use one bulk request, with the versions from the rows. Without rows, send nothing.
- Done: stored, deleted, already gone (404), or the index knows something newer (409). A **429** or another error from 500 up: leave the row alone. Every other error: park it.
- Return the number of rows that are done. If the whole request fails, throw, and mark nothing.

### hints
1. First translate each row into its action. A deleted product has an action without a document.
2. The items come back in the order of the rows, each under the name of its action. Sort the rows into three groups by the status.
3. Read the list of outcomes once more: two statuses that look like errors mean that there is nothing left to do.
