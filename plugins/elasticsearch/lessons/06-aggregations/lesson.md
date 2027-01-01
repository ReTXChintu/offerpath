---
id: aggregations
title: Aggregations and facets
order: 6
minutes: 22
interviewWeight: 3
topics: [elasticsearch, aggregations, facets, date histogram, post_filter]
---

## step facets
title: Facets that stay
kind: code
lang: javascript
check: script
minutes: 9

### concept
The boxes beside a result list, "Keyra (2), Klikk (4)", are **facets**. They are aggregations: the `GROUP BY` of Elasticsearch, computed in the same request as the hits.

```js
const res = await client.search({
  index: 'products',
  query: { match: { name: 'wireless' } },
  aggs: {
    categories: {                         // a name you choose
      terms: { field: 'category' },       // a bucket for each value
      aggs: { price: { avg: { field: 'price' } } }, // and a number inside each
    },
  },
});
res.aggregations.categories.buckets; // [{ key: 'audio', doc_count: 1, price: { value: 69 } }, …]
```

**Bucket** aggregations make groups (`terms`, `range`, `date_histogram`, `filter`), **metric** aggregations compute a number (`avg`, `sum`, `min`, `cardinality`). They work on `keyword`, numbers and dates, not on `text`.

Now the classic problem. Somebody picks the brand Keyra. If you put that into the query, the aggregation only sees Keyra products: the brand box has one line left, and nobody can switch to Klikk. `post_filter` solves it. It filters the **hits after** the aggregations were computed.

Everything else on the page, such as an average price, should follow the choice. Give that aggregation the same condition with a `filter` aggregation around it.

### interview
Facets are terms aggregations in the same request as the hits. When the user selects a brand, I apply that choice as a post_filter, so the brand facet still shows the other brands with their counts. Other aggregations that should respect the choice get it through a filter aggregation. With several facets, each one is filtered by all the choices except its own.

### task
Write `searchPage(client, { text, brand })` for the index `products`. It makes **one** request and returns:

```js
{
  items: ['kb-02', …],                      // skus, best first, at most 10
  total: 4,                                 // how many products fit
  brands: [{ brand: 'Keyra', count: 1 }, …], // most products first
  averagePrice: 37.88,                      // of the products that fit
}
```

- `text`: at least one word in the `name`.
- `brand` may be missing. When it is given, `items`, `total` and `averagePrice` are only about this brand, but `brands` still lists **all** brands that fit the text.
- Without any product, `averagePrice` is `null`.

### hints
1. Decide for each of the four values: does it follow the chosen brand or not? Only one of them doesn't.
2. There is a place in the request for a filter that works after the aggregations. It touches the hits and the total.
3. For the average, put an aggregation with the brand's condition around it. Without a brand, that condition can be one that fits everything.

## step months
title: Revenue per month
kind: code
lang: javascript
check: script
minutes: 8

### concept
`date_histogram` makes a bucket for each period. `calendar_interval: 'month'` knows that months differ in length; `fixed_interval: '30d'` doesn't.

Four details decide whether the chart is right:

- **Time zone.** Dates are stored in UTC. An order on 1 February at 02:00 in India is 31 January, 20:30, in UTC. Without `time_zone`, it lands in January.
- **Empty periods.** Gaps in the middle are filled with 0. Before the first and after the last document there is **nothing**, unless you ask for it with `extended_bounds`.
- **Format.** `format: 'yyyy-MM'` gives you `key_as_string` ready for the chart.

- **The end of the period.** An incomplete date stands for its **first** day. `lte: '2026-06'` ends on 1 June at 23:59:59, and the rest of June is missing. Ask for everything *before* the next month instead. Date math helps: `'2026-06||+1M'` is 1 July, and `/M` behind it would round down to the beginning of the month.

The range filter needs the same time zone as the buckets. `range` has a `time_zone` too.

### interview
For a chart by month I use a date_histogram with a calendar interval, and I set the time zone, otherwise orders around midnight are counted in the wrong month. Extended bounds make sure that empty months at the edges appear with zero, so the chart has no holes. The range filter gets the same time zone, and I write the end as "less than the first day of the next month", because an incomplete date means its first day.

### task
Write `revenuePerMonth(client, { from, to, timeZone })`. The index `orders` has documents like `{ placed: '2026-01-31T20:30:00Z', total: 49.5 }`. `from` and `to` are months such as `'2026-01'`, both included.

Return one entry for **every** month from `from` to `to`, also without orders:

```js
[{ month: '2026-01', orders: 3, revenue: 120.5 }, …]
```

Months begin and end at midnight in `timeZone`, for example `'Asia/Kolkata'`.

### hints
1. First get the months right without thinking about the time zone. Then look for every place in the request where a date is turned into a moment: there are two.
2. "Up to and including June" ends where July begins. Elasticsearch can do this arithmetic for you, behind two vertical bars after the date.
3. A month without orders at the end of the period has no document that could make a bucket. Say in the aggregation which period you want to see.

## step approximate
title: Counts that are a little wrong
kind: predict
minutes: 5
answer: 2

### concept
An index is split into **shards** (lesson 12), and each one works alone. For the top 10 brands, every shard sends its **own** best terms to the coordinating node, which adds them up. It doesn't send all of them: by default 25 (`size × 1.5 + 10`).

So a term can be left out on one shard although it has documents there. The answer tells you about it:

- `doc_count_error_upper_bound`: by how much a count can be too low, at worst;
- `sum_other_doc_count`: how many documents are in the buckets you don't see.

With a higher `shard_size`, more terms are compared and the result gets better. With one shard, or when a field has fewer different values than `shard_size`, it is exact.

`cardinality`, the number of different values, is an estimate by design: it uses HyperLogLog++ and a few kilobytes, whatever the number of values. Up to 3,000 (`precision_threshold`) it is close to exact.

### interview
Terms aggregations can be approximate, because each shard returns only its own top terms and the coordinating node merges them. Elasticsearch reports the possible error, and a larger shard_size reduces it. Cardinality is an estimate with HyperLogLog. For a facet that is fine; for an invoice I'd count in the database.

### task
Orders are spread over 3 shards. Somebody asks for the top 2 products and sets `shard_size: 2`. The number of orders per product is:

| | shard 1 | shard 2 | shard 3 | in total |
|---|---|---|---|---|
| lamp | 50 | 40 | 10 | 100 |
| mouse | 45 | 10 | 45 | 100 |
| chair | 5 | 45 | 50 | 100 |
| **stand** | 40 | 39 | 39 | **118** |

What does the aggregation return?

### choices
1. stand 118 and lamp 100. Elasticsearch always counts correctly in the end.
2. An error, because `shard_size` is too small for three shards.
3. chair 95 and lamp 90. The stand is missing, although it has the most orders.
4. stand 118 and chair 95.

### why
Each shard sends its two best: shard 1 sends lamp 50 and mouse 45, shard 2 chair 45 and lamp 40, shard 3 chair 50 and mouse 45. Added up: chair 95, lamp 90, mouse 90. Of the two with 90, the lamp comes first in the alphabet.

The stand is third everywhere, so no shard mentions it. The counts of chair and lamp are too low as well. The answer admits it: `doc_count_error_upper_bound` is 130, the sum of the last count each shard sent (45 + 40 + 45).

The default `shard_size` of 13 for the top 2 would have been exact here. Such errors come up with thousands of different values.
