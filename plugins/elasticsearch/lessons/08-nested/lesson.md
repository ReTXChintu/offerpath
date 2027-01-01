---
id: nested
title: Nested data
order: 8
minutes: 20
interviewWeight: 2
topics: [elasticsearch, nested, join field, denormalization, data modelling]
---

## step cross-match
title: The red shirt in L that doesn't exist
kind: code
lang: javascript
check: script
minutes: 7

### concept
A shirt comes in variants: red in S, and blue in L. Stored as an array of objects, it looks fine in `_source`. But Lucene knows no objects. The array is **flattened**:

```
variants.color → red, blue
variants.size  → S, L
```

Which colour belongs to which size is gone. So "red and L" finds this shirt, although nobody can buy it.

The field type **`nested`** keeps each object together. Each one is stored as a small hidden document of its own, next to its parent. You ask for them with a `nested` query:

```js
nested: {
  path: 'variants',
  query: { bool: { filter: [ /* conditions for ONE variant */ ] } },
}
```

All conditions inside must be true for the **same** variant. A normal query on `variants.color` finds nothing any more, because the parent doesn't have that field.

The price: a shirt with 50 variants is 51 documents in Lucene, and changing one variant writes all 51 again. Use it for small lists that belong together, and only when conditions are combined. For a list of plain values, such as tags, a normal field is right.

### interview
Arrays of objects are flattened in Elasticsearch, so conditions on two fields can match in two different objects. The nested type indexes each object as a hidden document, and a nested query requires all its conditions to hold in the same object. It costs more documents, and every change rewrites the whole parent, so I use it only when I have to combine conditions.

### task
Write two functions for the index `shirts` with documents like this:

```js
{ name: 'Plain shirt', variants: [{ color: 'red', size: 'S', price: 15, stock: 3 }, { color: 'blue', size: 'L', price: 19, stock: 0 }] }
```

- `createShirts(client)` creates the index. People search in `name`; colour and size are exact values.
- `findShirts(client, { color, size, maxPrice })` returns the `name`s of the shirts that have **one** variant with this colour, this size, a price of at most `maxPrice`, and something in stock.

### hints
1. Look at the mapping first: what does the field type have to be, so that colour, size and price of one variant stay together?
2. All four conditions go into the same place. If each got its own nested query, each could find another variant.
3. Inside that query, fields are written with their full path.

## step colours
title: Facets for variants
kind: code
lang: javascript
check: script
minutes: 7

### concept
Aggregations have the same border. A `terms` aggregation on `variants.color` finds no values at all, until you step inside:

```js
aggs: {
  variants: {
    nested: { path: 'variants' },       // from shirts to variants
    aggs: {
      sizes: {
        terms: { field: 'variants.size' },
        aggs: { shirts: { reverse_nested: {} } }, // and back to the shirts
      },
    },
  },
}
```

Inside, `doc_count` counts **variants**. A shirt that comes in red in three sizes counts three times. Customers see shirts, so the number in the box must be a number of shirts: `reverse_nested` goes back to the parents and counts each one once.

### interview
To aggregate over nested objects I wrap the aggregation in a nested aggregation. The counts are then numbers of nested objects. If the facet should show how many products there are, I add a reverse_nested aggregation inside each bucket and use its count.

### task
The index `shirts` from the last step is filled. Write `colourBoxes(client)`. It returns an entry for each colour:

```js
[{ color: 'red', shirts: 3, from: 15 }, …]
```

`shirts` is the number of **shirts** that come in this colour, and `from` the lowest price of a variant in this colour. Colours with the most shirts come first; with equal numbers, the alphabet decides.

### hints
1. Three levels: step into the variants, make a bucket for each colour, and compute two things in each bucket.
2. The count of the bucket is not the number you want. Which aggregation leads back to the shirts?
3. The buckets arrive ordered by the number of variants. The order you need is a different one, so look at what decides it, or sort the result yourself.

## step which-model
title: Nested, join, or two indices?
kind: predict
minutes: 6
answer: 3

### concept
Elasticsearch has no joins like a database. Four ways to handle related data:

| | How | Good when | Costs |
|---|---|---|---|
| **Denormalise** | copy the few fields you need into the document | you search and show them together; the default choice | a change of the company's name updates all its jobs |
| **nested** | hidden documents beside the parent | few objects, combined conditions | every change rewrites the parent and all its objects |
| **join** (parent and child) | separate documents on the **same shard**, `routing` needed | many children that change often, while the parent is big | slow queries (`has_child`), more memory |
| **Two indices** | two searches, or the id only | they are searched separately | the application puts them together |

The habit from SQL is to keep everything apart. Here the first question is: "What does one search result look like?" That is your document.

### interview
I start from the search result and denormalise: one document holds all that is needed to find and show it. Nested is for small lists with combined conditions. The join field is for the rare case of many children that are updated all the time, because its queries are slow and all of a family must live on one shard. Often data that changes all the time doesn't belong into the search index at all.

### task
A job board has 50,000 job postings of about 5 KB each. Recruiters want to see the number of applicants in the list. A popular job gets 2,000 applications in an hour. Each application (name, e-mail, letter) is stored in PostgreSQL.

How should the applications get into the search index?

### choices
1. As a nested array `applications` in the job, because they belong together.
2. As children with a `join` field, because they change often.
3. In the job as an array of plain objects; the flattening doesn't matter here.
4. Not at all: only a counter in the job, updated every minute or so for the jobs that changed.

### why
Nobody searches inside the applications here. Only a number is shown, so a number is all the index needs. PostgreSQL stays the place for the letters, which are personal data that shouldn't be copied without a reason.

With nested or plain objects, each of the 2,000 applications would rewrite the whole job with all applications so far. A join avoids that, but makes each list slower to count something a simple field can say. And the counter needn't be exact to the second: collecting the changes for a minute turns 2,000 updates into 60.
