---
id: design
title: Embedding vs referencing
order: 6
minutes: 14
interviewWeight: 3
topics: [mongodb, schema design, embedding, referencing, data modeling]
---

## step embed-or-reference
title: Embed or reference?
kind: predict
minutes: 4
answer: 2

### concept
In MongoDB you design for **how the data is read**, not only for what it is. The big question for every relationship: **embed** the related data inside the document, or **reference** it by id in another collection?

**Embed** when the data is:

- read together with the parent almost every time (a user's addresses, an order's items);
- small and **bounded** (a few addresses, not an endless list);
- owned by the parent (it has no life of its own).

**Reference** when the data:

- grows **without limit** (a post's comments, a user's orders over years);
- is **shared** by many parents (products used by many orders; you don't copy the whole product);
- is often read or updated **on its own**.

Hard limits help too: a document is at most **16 MB**, and a document that keeps growing gets slower to read and write.

Common middle ground: **reference, plus copy a few fields** you show often. Our orders keep `items[].price` (the price at the time of the order, which must not change later) and `city`, but only the product's id, not the whole product. That's called the *extended reference* pattern; keeping only the latest N items inside the parent is the *subset* pattern.

### interview
I model for the read patterns. I embed data that's read together, bounded and owned by the parent, like addresses or order items, so one read gets everything atomically. I reference data that grows without bound, is shared, or is accessed on its own, like comments, orders or products, partly because of the 16 MB document limit. Often I mix them: reference by id and copy a few display fields, or keep only the latest few items embedded.

### task
Which of these is the best design?

### choices
1. Embed every order a user ever placed inside the user document, so the profile page needs one read
2. Embed the full product (name, description, images, stock) inside each order item
3. Store each order in `orders` with a `userId`, and copy into each item the product's id, name and the price paid
4. Store the order's items in their own `orderItems` collection and always join them back

### why
Orders grow without limit, so they don't belong inside the user (that document would grow forever, toward 16 MB). A full product copy in every order duplicates data that changes (stock!) and wastes space. Items are read with their order every time and are bounded, so they stay embedded; each one references the product by id and copies just what the order must remember: the name and the price paid.

## step embed-and-reference
title: Use both: a capped embedded list and a joined reference
kind: code
lang: javascript
check: script
minutes: 6

### concept
Two techniques from real apps:

**Keep an embedded list bounded** with `$push` plus `$each` and `$slice`. `$slice: -3` keeps only the last 3 items after the push:

```js
{ $push: { recentSearches: { $each: [term], $slice: -3 } } }
```

**Join referenced documents in one query** with the pipeline form of `$lookup`, which can filter, sort and limit the joined side:

```js
{ $lookup: {
    from: 'orders',
    let: { uid: '$_id' },
    pipeline: [
      { $match: { $expr: { $eq: ['$userId', '$$uid'] } } },   // $$ = a variable from let
      { $sort: { createdAt: -1 } },
      { $limit: 3 },
    ],
    as: 'lastOrders',
} }
```

(`localField` / `foreignField` can be combined with `pipeline` too, from MongoDB 5.0.)

### interview
To keep an embedded array bounded I push with $each and $slice so only the newest N items stay, which avoids unbounded document growth. For referenced data I use $lookup with a sub-pipeline when I need just the latest few related documents, so the profile is built in one round trip with the sort and limit done in the database.

### task
Write two functions:

1. `addAddress(db, userId, address)` adds `address` to the user's `addresses` array, keeping **only the 3 newest** (the oldest is dropped).
2. `userProfile(db, userId)` returns, with **one** aggregation on `users`:

```js
{ name, addresses, lastOrders: [ { _id, total, createdAt }, … ] }
```

`lastOrders` holds the user's **3 most recent** orders, newest first, with only those three fields. Return `null` when the user does not exist.

### hints
1. For the address list, push with the each form and a negative slice of three.
2. For the profile: match the user by id, then a lookup with let and a sub-pipeline that matches the user's orders with $expr, sorts newest first, limits to three and projects the three fields; finish with a projection of name, addresses and lastOrders.
