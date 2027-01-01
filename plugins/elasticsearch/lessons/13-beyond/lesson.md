---
id: beyond
title: Vectors, OpenSearch and logs
order: 13
minutes: 22
interviewWeight: 2
topics: [elasticsearch, vector search, hybrid search, rrf, opensearch, elk stack, ilm]
---

## step hybrid
title: Words and meaning together
kind: code
lang: javascript
check: script
minutes: 11

### concept
BM25 finds **words**. "Something to rest my feet on" doesn't find a footrest. A language model can turn a text into a **vector**, a list of some hundred numbers, so that texts with a similar meaning are near each other. Elasticsearch stores them in a `dense_vector` field and finds the nearest ones:

```js
knn: { field: 'embedding', query_vector: [ … ], k: 10, num_candidates: 100 }
```

It uses an HNSW graph, which is fast and **approximate**: `num_candidates` is how many it looks at on each shard. (In this lab the vectors have 3 numbers, written by hand, and the search is exact. The requests are the same.)

Each side has its weakness. Vectors are bad at exact things: product numbers, names, "C++". Words are bad at meaning. **Hybrid search** runs both and joins the lists. But the scores can't be added: BM25 has no upper end, a cosine score is between 0 and 1.

**Reciprocal rank fusion** (RRF) looks only at the **places**. For each document, add up over all lists:

`1 / (60 + place)`, with the first place being 1

What is high in both lists wins. Nothing has to be tuned. Elasticsearch has an `rrf` retriever, but it needs a paid licence, and a few lines of code do the same.

### interview
BM25 is strong for exact terms, vector search for meaning, so I combine them. Their scores are not comparable, so I use reciprocal rank fusion, which only uses the rank in each list: one over sixty plus the rank, summed up. The vectors come from an embedding model, and the query must be embedded with the same model as the documents.

### task
Write two functions.

- `fuse(lists)` takes lists of ids, each with the best one first. It returns all ids once, in the order of reciprocal rank fusion with the constant 60. With equal scores, the id that appears first in the first list comes first.
- `hybridSearch(client, { text, vector })` searches the index `products` twice: for the words of `text` in `name`, and for the 10 nearest vectors to `vector` in the field `embedding`. It returns the **5** best `sku`s after fusion. Each of the two searches should bring at most 10 hits.

### hints
1. Keep a map from id to score and go through every list with its positions. JavaScript counts from 0, the formula from 1.
2. Two requests can run at the same time. If you put words and vector into one request, Elasticsearch adds their scores, and that is what you want to avoid.
3. JavaScript's sort keeps the order of equal elements. If you collect the ids in the right order, the rule for equal scores needs no extra work.

## step opensearch
title: The other client
kind: predict
minutes: 5
answer: 1

### concept
**OpenSearch** began as a copy of Elasticsearch 7.10. In 2021, Elastic moved its code from the Apache 2.0 licence to two others that forbid offering it as a service. Amazon went on with the last free version under a new name; since 2024 it belongs to a foundation of its own at the Linux Foundation. In the same year, Elastic added the AGPL as a further choice, so Elasticsearch is open source again.

What does that mean for you?

- **The ideas are the same:** Lucene, mappings, analysers, the query language, BM25, aggregations, aliases, bulk. All that you learn here works there.
- **They drift apart:** vector search has other field types and queries, security and alerting are built in there, and ES|QL exists only in Elasticsearch.
- **Each has its own client** and its own version numbers. Amazon's managed service offers OpenSearch, and Elasticsearch only up to 7.10.

### interview
OpenSearch is the Apache-licensed fork of Elasticsearch 7.10, started by AWS after Elastic changed its licence in 2021. The core is the same: Lucene, mappings, the query DSL, aggregations. I'd choose OpenSearch on AWS or when the licence matters, and Elasticsearch for its newest features. The clients are separate, and the newer features differ.

### task
A service uses Amazon OpenSearch. A colleague installs the official `@elastic/elasticsearch` client, version 9, and points it at the OpenSearch address. The first request is a simple search. What happens?

### choices
1. It works: the search API is the same in both.
2. The client throws an error, because the server is not Elasticsearch.
3. It works for searches, but indexing fails.
4. The server translates the request to the newer version.

### why
Since version 7.14, the official client checks the answers: a real Elasticsearch sends the header `x-elastic-product: Elasticsearch`. Without it, the client throws an `UnsupportedProductError`: "The client noticed that the server is not Elasticsearch and we do not support this unknown product."

The query itself would be understood. The solution is `@opensearch-project/opensearch`. Its API looks much like the older version of the Elasticsearch client, with the request in a `body`.

## step logs
title: Ninety days of logs
kind: predict
minutes: 6
answer: 3

### concept
Most Elasticsearch clusters don't hold products, they hold **logs**. The **ELK stack**:

- **Elasticsearch** stores and searches them;
- **Logstash** receives, parses and enriches them (today often an ingest pipeline inside Elasticsearch instead);
- **Kibana** shows them: search, charts, alerts;
- **Elastic Agent** or Filebeat collects them on each machine. OpenTelemetry is the neutral way to do it.

Write logs as **JSON** with fixed fields, such as `@timestamp`, `level`, `service` and `trace_id`. Then nobody has to take lines apart with patterns, and a trace id leads through all services.

Logs only grow, are never changed, and old ones are worth less. So there isn't one index but a chain of them. A **data stream** is one name for the whole chain. Writing goes to the newest index. A **rollover** starts the next one when the current index is 50 GB big or a day old. **Index lifecycle management** (ILM) takes care of age: *hot* on fast disks, *warm*, *cold*, and then deletion.

### interview
For logs I use structured JSON with a trace id, collected by an agent into a data stream. Rollover starts a new backing index by size or age, and a lifecycle policy moves old ones to cheaper nodes and deletes them in the end. Deleting a whole index is almost free, while deleting single documents is expensive.

### task
A single index `logs` has grown to 2 TB. Logs older than 90 days should go, every night. How?

### choices
1. A nightly `_delete_by_query` with `@timestamp` older than `now-90d`.
2. A time to live on each document, as in MongoDB or Redis.
3. A nightly `_reindex` of the last 90 days into a new index.
4. Change to a data stream with rollover and a lifecycle policy, which deletes whole old indices.

### why
A delete only **marks** a document. Its space comes back when segments are merged, which means reading and writing gigabytes. Every night that would be a 90th of 2 TB, more than 20 GB, next to the normal load. Elasticsearch has had no time to live for single documents for a long time.

Dropping an index deletes its files: done in a moment. That is why data with an age is split by time from the start. For the 2 TB that are there already, reindex once into the data stream, or let the old index stay and delete it after 90 days.
