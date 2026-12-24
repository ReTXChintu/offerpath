---
id: project
title: "Mini project: an orders report API"
order: 10
minutes: 20
interviewWeight: 2
project: true
topics: [mongodb, indexes, aggregation, keyset pagination, project]
---

## concept
You build the data layer of a small admin API for the shop: an orders list per city that stays fast at any page, and a city report for a date range. It uses most of the plugin: the ESR rule, keyset pagination, explain(), and an aggregation with `$facet`. Say your design out loud as you go, as you would in a live interview.

## step orders-list
title: A fast orders list per city
kind: code
lang: javascript
check: script
minutes: 8

### concept
The admin screen shows a city's orders, newest first, 20 at a time, with "Load more". Requirements:

- the same speed on page 1 and page 500 → **keyset** pagination on `(createdAt, _id)`;
- an index that serves the filter **and** the sort → equality on `city` first, then the sort fields, in the same directions as the sort;
- the response sends only what the table shows.

When you are done, the explain output for a page should show an `IXSCAN` on your index and **no** `SORT` stage. (With the keyset `$or` the plan may show an `OR` or `SORT_MERGE` stage: that merges two index scans that are already sorted, which is fine.)

### interview
For a list endpoint I design the index from the query: equality on city, then createdAt and _id in the sort's direction, so the index serves both the filter and the order with no in-memory sort. Pages use a keyset cursor on createdAt and _id, so every page costs the same and new orders don't shift pages, and I project only the columns the table shows.

### task
Write two functions:

1. `setupOrders(db)` creates the index the list needs.
2. `listOrders(db, { city, after, size })` returns `{ items, next }`:
   - `items`: up to `size` orders of that `city`, newest first by `createdAt`, then `_id` descending, each with only `_id`, `total`, `status` and `createdAt`;
   - `after` is `null` or the `next` of the previous page; `next` is `{ createdAt, _id }` of the last item, or `null` when the page is not full.

### hints
1. The index starts with the city field, then the date and the id, both descending like the sort.
2. Build the filter from the city plus, when after is given, an or of "older date" and "same date with a smaller id"; sort, limit, project, and build next from the last item.

## step city-report
title: A city report in one aggregation
kind: code
lang: javascript
check: script
minutes: 8

### concept
The report page for one city and a date range shows four numbers and two small tables. One aggregation does it:

1. `$match` the city, the range (`$gte` from, `$lt` to) and leave out cancelled orders. It comes first, so it can use your index from the last step.
2. `$facet` with three sub-pipelines: the totals, the split by status, and the top products (which needs `$unwind`).
3. A final `$project` (or a few lines of JavaScript) to shape the one result document.

Ranges on dates: use a half-open range `[from, to)`, so that consecutive reports never count an order twice.

### interview
For a dashboard I run one aggregation: $match first on the indexed fields and the date range, then $facet for the totals, the status split and the top products, and a final projection to the response shape. A half-open date range avoids double counting at boundaries, and one round trip keeps all numbers consistent.

### task
Write `cityReport(db, city, from, to)`. It considers the orders of `city` with `from <= createdAt < to` and a status other than `cancelled`, and returns:

```js
{
  orders: 57,                 // how many
  revenue: 182340,            // the sum of total
  avgOrder: 3198.95,          // revenue / orders, rounded to 2 decimals (0 when no orders)
  byStatus: [ { status: 'paid', orders: 31, revenue: 99000 }, … ],   // revenue descending
  topProducts: [ { sku: 'P042', units: 9 }, … ],                     // 3 by units, ties by sku
}
```

Use **one** aggregation with `$match` as its first stage. With no matching orders, return zeros and empty lists.

### hints
1. Match the city, the half-open date range and a status that is not cancelled. Then $facet with: a group over everything for the count and the sum, a group by status, and unwind items, group by sku, sort and limit three.
2. Take the single result document and shape it: the totals facet may be empty, so default to zero, and round the average to two decimals.
