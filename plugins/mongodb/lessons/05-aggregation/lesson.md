---
id: aggregation
title: The aggregation pipeline
order: 5
minutes: 30
interviewWeight: 3
topics: [mongodb, aggregation, aggregation pipeline, $match, $group, $lookup, $unwind, $facet]
---

## concept
An aggregation is a list of **stages**. Documents flow through them in order, like a Unix pipe: each stage takes the documents from the one before and passes new documents on.

```js
await db.collection('orders').aggregate([
  { $match: { status: 'paid' } },
  { $group: { _id: '$city', revenue: { $sum: '$total' } } },
  { $sort: { revenue: -1 } },
]).toArray();
```

`'$city'` with a dollar inside a string means "the value of the field city".

In the first steps you return the **pipeline** (an array); the checks run it on `orders` and also look at its stages.

## step match-group
title: $match first, then $group
kind: code
lang: javascript
check: script
minutes: 6

### concept
`$group` makes one output document per distinct `_id` and computes **accumulators** over each group: `$sum`, `$avg`, `$min`, `$max`, `$count`, `$push`, `$addToSet`, `$first`, `$last`.

```js
{ $group: { _id: '$city', revenue: { $sum: '$total' }, orders: { $sum: 1 } } }
```

`$sum: 1` counts documents. The group key always comes out as `_id`, so a `$project` afterwards renames it:

```js
{ $project: { _id: 0, city: '$_id', revenue: 1, orders: 1 } }
```

**Put `$match` first.** At the start of a pipeline, `$match` can use indexes, and every stage after it handles fewer documents. A `$match` after a `$group` filters the groups, which is a different question (like SQL's `HAVING`).

### interview
An aggregation pipeline is a sequence of stages where each one transforms the stream of documents. I put $match as early as possible so it can use an index and shrink the data, then $group with accumulators like $sum and $avg, then $project to rename _id and shape the output, and $sort last. A $match after $group works like HAVING in SQL.

### task
Write `revenueByCity()`. It returns a pipeline for `orders` that gives, for orders with status **paid** or **shipped** only:

```js
{ city: 'Pune', revenue: 123450, orders: 87 }
```

one document per city, sorted by `revenue` descending. `$match` must be the first stage.

### hints
1. Filter first on the two statuses, then group by the city field, summing the total and counting with a sum of one.
2. Add a projection that hides the group id and copies it into city, then sort by revenue descending.

## step unwind
title: $unwind arrays
kind: code
lang: javascript
check: script
minutes: 6

### concept
Our orders have an `items` array. To count units **per product**, you need one document per item. `$unwind` does that:

```js
// { _id: 1, items: [A, B] }   →   { _id: 1, items: A }, { _id: 1, items: B }
{ $unwind: '$items' }
```

After it, `items` is a single object, so you can group by `'$items.sku'` and sum `'$items.qty'`.

Watch out: an order with an **empty** `items` array (or none) disappears after `$unwind`. Use `{ $unwind: { path: '$items', preserveNullAndEmptyArrays: true } }` to keep it.

`$sum` on a field that holds an **array** does not add up its numbers inside `$group`: it treats the array as "not a number" and adds 0. A typical silent bug.

### interview
$unwind turns one document with an array into one document per element, which I need before grouping by something inside the array, like units per product across orders. It drops documents with empty or missing arrays unless I set preserveNullAndEmptyArrays. After grouping I sort and $limit for top-N reports.

### task
Write `topProducts(limit)`. It returns a pipeline for `orders` that gives the `limit` products with the most **units sold** in **paid** or **shipped** orders:

```js
{ sku: 'P042', units: 61 }
```

sorted by `units` descending, and by `sku` ascending when units tie.

### hints
1. After filtering, turn each order into one document per item, then group by the item's sku and sum the item's quantity.
2. Sort by units descending and by the group id ascending, cut with $limit, then project the id into sku.

## step lookup
title: $lookup (a left join)
kind: code
lang: javascript
check: script
minutes: 6

### concept
`$lookup` brings in documents from another collection, like a SQL left outer join. The matches arrive as an **array**:

```js
{
  $lookup: {
    from: 'products',          // the other collection
    localField: 'productId',   // field here
    foreignField: '_id',       // field there
    as: 'product',             // new array field
  },
},
{ $unwind: '$product' },       // one product per review: make it an object
```

Order matters for speed: every document that reaches `$lookup` costs one lookup. **Group, filter, sort and limit first**, then join only the few documents left. The joined collection should have an index on `foreignField` (`_id` always has one).

`$round: ['$avg', 2]` rounds a number to 2 decimals.

### interview
$lookup is a left outer join to another collection inside the pipeline; matches come back as an array, which I usually $unwind when there's exactly one. I place it as late as possible, after grouping, filtering and limiting, so it runs for a handful of documents, and I make sure the foreign field is indexed.

### task
Write `bestRated()`. It returns a pipeline for **`reviews`** that finds the 5 best rated products with **at least 8 reviews**:

```js
{ name: 'Smart Lamp 61', avgStars: 4.27, reviews: 11 }
```

- `avgStars`: the average of `stars`, rounded to 2 decimals;
- sorted by the average (not the rounded one) descending, then by `reviews` descending, then by the product id ascending (so ties always come out in the same order);
- `name` comes from `products`; do the `$lookup` **after** the `$limit`.

### hints
1. Group reviews by productId with an average and a count, keep the groups with at least eight, sort, and limit to five.
2. Then look up the products collection by the group id, unwind the result, and project the product's name, the rounded average and the count.

## step facet
title: Several results in one query: $facet
kind: code
lang: javascript
check: script
minutes: 6

### concept
A search page often needs three things at once: the first page of results, the total count, and filter counts (how many items per tag). `$facet` runs **several sub-pipelines on the same input** and returns one document with one array per facet:

```js
[
  { $match: { category: 'books' } },
  { $facet: {
      items: [ { $sort: { price: 1 } }, { $limit: 5 } ],
      total: [ { $count: 'n' } ],                         // [{ n: 24 }]
      tags:  [ { $unwind: '$tags' }, { $sortByCount: '$tags' } ],
  } },
]
```

`$sortByCount: '$tags'` is a short way to group by the value, count, and sort by the count descending.

One request instead of three, and the counts always match the same data. The result of `$facet` is one document, limited to 16 MB, so always limit the item lists.

### interview
$facet runs several sub-pipelines over the same matched documents and returns one document with an array per facet, so a search API can get the page of results, the total count and the filter counts in a single round trip. I keep each facet small, since the combined result is one document under the 16 MB limit.

### task
Write `searchPage(db, category)`. It runs **one** aggregation on `products` and returns:

```js
{
  items: [ { name, price }, … ],   // the 5 cheapest in the category; ties by name
  total: 24,                       // a number: all products in the category
  tags: [ { _id: 'sale', count: 7 }, … ],  // tag counts in the category, most used first
}
```

When the category has no products, `total` is `0` and both lists are empty.

### hints
1. Match the category, then one $facet with three sub-pipelines: sorted and limited items with a projection, a count, and tags unwound and counted.
2. The aggregation gives back an array with one document. Take it, and turn the count facet into a number, using zero when its array is empty.

## step stage-order
title: Predict the pipeline's output
kind: predict
minutes: 3
answer: 1

### concept
Read a pipeline stage by stage and write down what comes out of each one. Two traps from this lesson: `$unwind` drops documents whose array is empty or missing, and `$sum: 1` counts the documents that **reach** the `$group`.

### interview
When I debug a pipeline I run it one stage at a time and look at the documents in between. The usual surprises are $unwind silently dropping documents with empty arrays and a $match that filters groups when it should filter documents.

### task
`carts` has three documents:

```js
{ user: 'a', items: ['pen', 'ink'] }
{ user: 'b', items: [] }
{ user: 'c', items: ['pen'] }
```

What does this return?

```js
db.carts.aggregate([
  { $unwind: '$items' },
  { $group: { _id: null, lines: { $sum: 1 }, users: { $addToSet: '$user' } } },
])
```

### choices
1. `{ _id: null, lines: 3, users: ['a', 'b', 'c'] }`
2. `{ _id: null, lines: 3, users: ['a', 'c'] }` (users in any order)
3. `{ _id: null, lines: 4, users: ['a', 'b', 'c'] }`
4. `{ _id: null, lines: 2, users: ['a', 'c'] }`

### why
`$unwind` makes three documents (a/pen, a/ink, c/pen) and drops user b, whose array is empty. `$sum: 1` counts those three, and `$addToSet` collects a and c. `$addToSet` does not keep any order.
