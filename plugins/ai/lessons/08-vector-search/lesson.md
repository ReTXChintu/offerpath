---
id: vector-search
title: "Vector search: exact, then fast"
order: 8
minutes: 20
interviewWeight: 3
topics: [vector search, vector database, vector databases, pgvector, hnsw, approximate nearest neighbor]
---

## step top-k
title: The best k, and only those you may use
kind: code
lang: javascript
check: script
minutes: 6

### concept
Vector search is a sentence: compare the question's vector with **every** row and take the best k. That is **exact** search. For some ten thousand chunks it is fast enough, always right, and has nothing to tune. Many projects never need more, so start here.

Three details decide whether the result is useful:

- **Filter first, then take the best k.** If you take the best 5 of all customers and then throw away the other customers' rows, you may be left with one, or none, although this customer has twenty good ones.
- **A minimum score.** There are always 5 "nearest" chunks, also for a question about the weather. Without a threshold the model gets five texts that have nothing to do with it.
- **Find the threshold by measuring**, with questions that have an answer and questions that have none. It is different for every embedding model.

### interview
Exact search compares the query with every row that passes the filter. It is simple and has perfect recall, and up to tens of thousands of vectors per tenant it is often fast enough. I apply metadata filters before choosing the top k, not after, and I use a minimum score that I calibrated on real questions, because the nearest chunk isn't always a relevant one.

### task
Write `search(rows, query, { k, minScore, allowed })`.

- `rows` is a list of `{ id, vector, … }` with normalised vectors, `query` is a normalised vector, so the dot product is the similarity.
- Only rows for which `allowed(row)` is true count.
- Only rows with a score of at least `minScore` count.
- Return the best `k`, best first, as `{ id, score }`. With the same score, the smaller `id` comes first.
- Don't change `rows` or their order.

### hints
1. The order of the steps is the whole exercise: who may be in, how good is each, which are good enough, sort, cut.
2. Array methods that return a new list keep the given one as it is. `sort` is not one of them.

## step approximate
title: "Faster, and a little wrong"
kind: code
lang: javascript
check: script
minutes: 10

### concept
With millions of rows, comparing all of them takes too long. An **approximate** index (ANN) looks at a small part only. It is much faster, and now and then it misses a row that belongs in the result. The share it finds is the **recall**: of the true best 10, how many are in my 10?

Two kinds you will meet, also in pgvector:

- **IVF** ("inverted file"): the vectors are sorted into lists around centres. A search looks at the centres first, then only into the few nearest lists. More lists to look into (`probes`): better recall, slower. It needs data before it is built, because the centres come from the data.
- **HNSW**: a graph in several layers. A search jumps from neighbour to neighbour, closer each time. A better trade between speed and recall, but it takes more memory and longer to build. `ef_search` is its dial.

Both have a dial between fast and right, and both give wrong results **silently**. So measure the recall against an exact search on your own data, after building the index and again when the data has grown.

You build the simple one, IVF, here. The centres are given. A real index finds them with a clustering method.

### interview
An approximate index trades recall for speed: it looks at a small part of the vectors and can miss a true neighbour. IVF groups vectors into lists and searches the nearest ones; HNSW walks a layered graph, with better speed at the same recall but more memory and slower builds. I tune probes or ef_search by comparing with an exact search on a sample, and I only add the index when exact search is too slow.

### task
`similarity(a, b)` is given as an argument; a higher number means nearer. The checks count how often you call it.

- `buildIndex(rows, centres, similarity)`: put each row (`{ id, vector }`) into the list of its nearest centre. Return whatever your search needs.
- `searchIndex(index, query, { k, probes, similarity })`: find the `probes` centres nearest to the query, look only into their lists, and return the best `k` as `[{ id, score }]`, best first.
- `recall(found, exact)`: which share of the ids in `exact` is also in `found`? Both are lists of `{ id }`. For an empty `exact` it is 1.

### hints
1. "Which are the best n of this list for this vector?" is asked three times: the nearest centre for a row, the nearest centres for the query, the nearest rows. Write it once.
2. In a search, compare the query with the centres and with the rows in the chosen lists, and with nothing else. If you score every row first, it is an exact search with extra work.

## step filter-and-index
title: pgvector returns one row instead of five
kind: predict
minutes: 4
answer: 1

### concept
Where do the vectors live?

- **In your own database.** With PostgreSQL, the extension **pgvector** adds a `vector` type, distance operators (`<=>` is the cosine distance) and the indexes HNSW and IVFFlat. Your chunks sit next to your users and permissions, in the same transaction and the same backup, and one SQL query can filter, join and search. For most products that is the sensible start. MongoDB, Elasticsearch and others have vector search too.
- **In a store made for it**, hosted or your own. Worth it for very many vectors, very many searches, or features your database lacks. The price is a second system that must be kept in sync, and permissions that have to be copied into it.

Whatever you choose, look at how it combines a **filter** with the approximate index:

- The simple way walks the index first and filters **afterwards**. It is fast, but a strict filter can throw nearly everything away.
- Better ways: continue walking until enough rows pass (pgvector calls this an iterative scan; whether it is on by default depends on the version), a partial index or a partition per big tenant, or an ordinary index on the filter column and an exact search over the few rows that are left.

### interview
If the product already runs on PostgreSQL, I start with pgvector: the chunks live beside the permissions, in one transaction, and SQL does the filtering. I check how filters work together with the approximate index, because filtering after the index scan can return too few rows. For small tenants an exact search over the filtered rows is often the best plan, and EXPLAIN shows which one I got.

### task
A table has 1,000,000 chunks of 500 tenants and an approximate index on `embedding`. This query should return 5 rows:

```sql
SELECT id FROM chunks
WHERE tenant_id = 7
ORDER BY embedding <=> $1
LIMIT 5;
```

For tenant 7, who has 2,000 chunks, it returns **one**. An exact search finds five good ones. What is happening?

### choices
1. The embedding model is too weak for this tenant's texts.
2. The index gives its nearest candidates of **all** tenants, and the filter then removes nearly all of them.
3. `LIMIT 5` is applied before `ORDER BY`.
4. The cosine distance needs normalised vectors, and tenant 7's are not.

### why
The scan of the index gives a small number of candidates, say 40, from all tenants. On average only one in 500 belongs to tenant 7. The filter runs afterwards, and little is left.

Solutions: let the index continue until enough rows pass, give big tenants a partition or a partial index, or, with only 2,000 rows here, use an ordinary index on `tenant_id` and compare them all exactly. Cosine distance doesn't need normalised vectors, because it divides by the lengths itself.
