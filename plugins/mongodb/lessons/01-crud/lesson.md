---
id: crud
title: CRUD with the Node driver
order: 1
minutes: 20
interviewWeight: 3
topics: [mongodb, crud, node driver, update operators, upsert]
---

## concept
Every step runs your code against a real MongoDB 8 server (in memory, on your computer) with a small shop in it: `users` (300), `products` (120), `orders` (2000) and `reviews` (600). Each run gets a fresh copy, so you can't break anything.

Your code is an ES module. It exports functions; the checks call them with `db`, a database object from the official Node driver (`mongodb` 6). Everything the driver does is async, so always `await`.

## step insert-and-find
title: Insert a document and find it again
kind: code
lang: javascript
check: script
minutes: 5

### concept
MongoDB stores **documents** (JSON-like objects, saved as BSON) in **collections**. There is no fixed table schema: two documents in one collection can have different fields.

Every document has an `_id`. If you don't give one, the driver makes an **ObjectId**: 12 bytes, unique, and roughly sorted by creation time (its first 4 bytes are a timestamp).

```js
const products = db.collection('products');

const res = await products.insertOne({ sku: 'P900', name: 'Desk', price: 300 });
res.insertedId;                    // an ObjectId

await products.insertMany([{ sku: 'P901' }, { sku: 'P902' }]);

const one = await products.findOne({ sku: 'P900' });        // a document or null
const many = await products.find({ price: { $lt: 50 } }).toArray();
```

- `findOne` returns the document or `null`.
- `find` returns a **cursor**, not an array. Nothing is read until you iterate it or call `toArray()`. Forgetting `toArray()` (or `await`) is the most common bug.
- `{ sku: 'P900' }` is an equality filter: "documents where sku is P900".

### interview
MongoDB stores BSON documents in collections without a fixed schema, and every document has a unique _id, by default an ObjectId whose first bytes are a timestamp. With the Node driver I use insertOne or insertMany to write, findOne for one document or null, and find, which returns a lazy cursor that I read with toArray or iterate.

### task
Write two functions:

1. `addProduct(db, product)` inserts `product` into `products` and returns the new document's `_id`. Set `stock` to `0` when the product has no `stock` field. Don't change the object you were given.
2. `findBySku(db, sku)` returns the product with that `sku`, or `null` when there is none.

### hints
1. insertOne gives back a result object; the new id is one of its fields. Build a new object for the insert, with stock defaulting to zero, instead of changing the argument.
2. For the lookup, findOne with an equality filter on sku already returns null when nothing matches, as long as you await it.

## step update-operators
title: Update operators: $set and $inc
kind: code
lang: javascript
check: script
minutes: 5

### concept
An update needs **update operators**. Without them you would replace the whole document.

```js
await products.updateOne(
  { sku: 'P001' },                              // which document
  { $set: { price: 99 }, $inc: { stock: 5 } },  // what to change
);
```

| Operator | Does |
|---|---|
| `$set` | sets fields (creates them if missing) |
| `$unset` | removes fields |
| `$inc` | adds a number (negative to subtract), atomically |
| `$push` / `$addToSet` | adds to an array (`$addToSet` skips duplicates) |
| `$pull` | removes matching items from an array |

`updateOne` returns counts (`matchedCount`, `modifiedCount`), **not** the document. When you need the document back, use `findOneAndUpdate` with `returnDocument: 'after'` (the default is `'before'`!). In driver 6 it returns the document itself, or `null`.

Why `$inc` and not "read, add, write"? Two requests at the same time would both read 10 and both write 15: one restock is lost. `$inc` happens inside the server, on one document, atomically.

### interview
Updates use operators like $set, $unset, $inc, $push and $addToSet, so I change only the fields I mean to. For counters and stock I use $inc, because it's atomic on the server, while reading, adding and writing back in the app loses updates under concurrency. When I need the updated document back, I use findOneAndUpdate with returnDocument set to after.

### task
Write `restock(db, sku, qty)`. It must:

- **add** `qty` to the product's `stock` (not replace it);
- set `restockedAt` to the current date (`new Date()`);
- keep every other field;
- return the product **after** the update, or `null` when the sku does not exist.

### hints
1. You need two operators in one update: one that adds to a number and one that sets a field.
2. Use findOneAndUpdate with the option that returns the document after the change. In driver 6 the call itself resolves to the document.

## step upsert-and-arrays
title: Upserts and array operators
kind: code
lang: javascript
check: script
minutes: 5

### concept
**Upsert** = update, or insert when nothing matches. It is perfect for counters:

```js
await db.collection('dailyViews').updateOne(
  { sku: 'P001', day: '2026-12-24' },   // the filter's equality fields go into a new document
  { $inc: { views: 1 } },
  { upsert: true },
);
```

The first call inserts `{ sku, day, views: 1 }`; later calls only add 1. One round trip, no "does it exist?" check, no race.

For arrays:

- `$push: { tags: 'gift' }` always adds (duplicates too);
- `$addToSet: { tags: 'gift' }` adds only if it is not there;
- `$pull: { tags: 'gift' }` removes it.

To delete, `deleteOne(filter)` and `deleteMany(filter)` return `deletedCount`. Careful: `deleteMany({})` deletes everything.

### interview
An upsert updates the matching document or inserts one built from the filter's equality fields and the update, in one atomic call, which makes it ideal for counters and "create or update" endpoints. For arrays I use $addToSet when duplicates aren't allowed, $push otherwise, and $pull to remove items.

### task
Write three functions:

1. `trackView(db, sku, day)` counts a product view in the `dailyViews` collection: one document per `sku` and `day` with a `views` counter. The first view creates it.
2. `addTag(db, sku, tag)` adds `tag` to the product's `tags`, **never twice**.
3. `removeTag(db, sku, tag)` removes `tag` from the product's `tags`.

### hints
1. For the counter: an update that increases views, with the option that inserts when nothing matches. The filter has both the sku and the day.
2. For tags there is one operator that adds only missing items, and one that removes matching items.
