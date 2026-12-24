---
id: transactions
title: Transactions
order: 8
minutes: 14
interviewWeight: 2
topics: [mongodb, transactions, acid, atomicity, replica set]
---

## step single-document
title: Do you need a transaction?
kind: predict
minutes: 3
answer: 0

### concept
In MongoDB **every write to one document is atomic**, however many fields and arrays it changes. Other readers see the document before or after the update, never half of it.

That's why good document design removes most needs for transactions: when the data that must change together lives in **one document**, one `updateOne` is enough.

Since MongoDB 4.0 there are also **multi-document ACID transactions**, for changes across documents or collections that must all happen or none (money between two wallets, an order plus a stock reservation). They need a **replica set** (or a sharded cluster): a single standalone `mongod` can't run them. In production even a one-node replica set works. Transactions cost more (locks, a 60-second default limit, retries on conflicts), so use them when the design truly needs them.

### interview
Single-document writes are always atomic in MongoDB, so I first try to model data that changes together in one document. When a change spans documents, like moving money between two wallets, I use a multi-document transaction, which needs a replica set. They're ACID but heavier, with a time limit and conflicts to retry, so I don't reach for them by default.

### task
An order document has `status` and a `history` array. When an order ships you run:

```js
orders.updateOne(
  { _id: id, status: 'paid' },
  { $set: { status: 'shipped' }, $push: { history: { status: 'shipped', at: new Date() } } },
)
```

Can a reader ever see `status: 'shipped'` without the new history entry?

### choices
1. No: one update on one document is atomic, so no transaction is needed
2. Yes, unless you wrap it in a transaction
3. Yes, on a replica set; no on a single server
4. Only when the history array is very large

### why
Both changes are in one update on one document, and single-document writes are atomic. A transaction is only needed when several documents must change together.

## step transfer
title: Move money with a transaction
kind: code
lang: javascript
check: script
minutes: 7

### concept
With the Node driver, a transaction runs inside a **session**. `withTransaction` starts it, commits when your callback finishes, **aborts** when it throws (and rethrows the error), and retries on temporary conflicts by itself:

```js
const session = client.startSession();
try {
  await session.withTransaction(async () => {
    await a.updateOne(filter1, update1, { session });   // pass the session to EVERY call
    await b.insertOne(doc, { session });
  });
} finally {
  await session.endSession();
}
```

Forget `{ session }` on one call and that write happens **outside** the transaction: it is not rolled back.

Two more points for money:

- Check and change in **one** write: `updateOne({ _id, balance: { $gte: amount } }, { $inc: { balance: -amount } })`. If `matchedCount` is 0, there wasn't enough money. Reading the balance first and writing later has a race.
- The callback may run more than once (on retry), so it should only do database work, not send emails.

### interview
I run multi-document changes in a session with withTransaction, passing the session to every operation; it commits at the end, aborts and rethrows on an error, and retries transient conflicts. For balances I combine the check and the change in one conditional update, so there's no read-then-write race, and I throw when matchedCount is zero so the whole transfer rolls back.

### task
`wallets` look like `{ _id: 'w1', owner: 'Meera', balance: 500 }`. Write `transfer(client, db, fromId, toId, amount)`:

- move `amount` from `fromId` to `toId` and insert `{ fromId, toId, amount, at }` into `transfers`;
- throw an `Error` with the message **`Not enough money`** when `fromId` has less than `amount`;
- throw **`No such wallet`** when `toId` does not exist;
- **all or nothing**: after an error, no balance has changed and no transfer was recorded, even when many transfers run at the same time.

### hints
1. Start a session and do all three writes inside withTransaction, each with the session option. End the session in a finally block.
2. Debit with a filter that also requires a balance of at least amount, and throw when nothing matched; credit the target and throw when nothing matched. Throwing inside the callback aborts everything.
