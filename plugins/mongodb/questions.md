# MongoDB interview questions

Short model answers. Say them in your own words.

### 1. SQL or NoSQL: when do you pick MongoDB?
MongoDB fits data that is read as whole documents, has a flexible or nested shape, and needs easy horizontal scaling through sharding. PostgreSQL fits strongly relational data with many joins, strict integrity across tables and heavy reporting. I've used both: when data turned out to be very relational and multi-tenant, moving it to Postgres was the right call.

### 2. What is a document, and what is an ObjectId?
A document is a BSON object (JSON-like, with extra types such as dates, ObjectId and Decimal128) stored in a collection, at most 16 MB. Every document has a unique `_id`; by default the driver makes an ObjectId: 12 bytes whose first 4 are a timestamp, so ids are roughly ordered by creation time.

### 3. find vs findOne, and what is a cursor?
`findOne` returns one document or null. `find` returns a cursor, a lazy pointer to the results that fetches them in batches as you iterate or call `toArray()`. Forgetting to read the cursor or to await is a common bug.

### 4. Why use update operators like $set and $inc?
They change only the named fields, atomically on the server. `$inc` for counters and stock avoids the lost-update race of reading, adding and writing back in the app. Without operators you would replace the whole document.

### 5. What is an upsert?
An update with `upsert: true`: if a document matches, it's updated; if not, one is inserted from the filter's equality fields plus the update. It's one atomic call, ideal for counters and "create or update" logic. Concurrent upserts on a field without a unique index can still insert duplicates, so pair it with a unique index when that matters.

### 6. When do you need $elemMatch?
When several conditions must hold for the same element of an array of objects. With dot notation each condition can match a different element, which gives wrong results that look right with small test data.

### 7. Embedding vs referencing?
Embed data that is read together, small and bounded, and owned by the parent, such as addresses or order items. Reference data that grows without limit, is shared, or is used on its own, such as comments, orders or products. Often I mix them: reference by id and copy a few fields I need, like the price paid.

### 8. What is the 16 MB limit and how does it affect design?
A single document can't exceed 16 MB. It rules out unbounded arrays inside a document, such as every order a user ever placed. Bounded lists, the subset pattern (keep only the latest N embedded) or a separate collection solve it.

### 9. What happens without an index? How do you check a query?
The server does a COLLSCAN and reads every document. With a matching index it does an IXSCAN. I run `explain('executionStats')` and compare `totalDocsExamined` and `totalKeysExamined` with `nReturned`; ideally they're close.

### 10. Explain the ESR rule.
For compound indexes: Equality fields first, then Sort fields, then Range fields. The index then narrows to the equal keys and returns them already in sort order, so the plan needs no in-memory SORT stage, and the range is applied to the index keys.

### 11. What is the prefix rule?
A compound index on a, b, c also serves queries on a, and on a with b, but not on b or c alone, because the keys are sorted by a first.

### 12. Name some index types.
Single field, compound, multikey (on array fields, automatic), unique, partial (only documents matching a filter), sparse, TTL (expires documents after `expireAfterSeconds` on a date field), text, geospatial (2dsphere), hashed (for sharding), and wildcard indexes.

### 13. What is a covered query?
A query whose filter and returned fields are all in one index, with `_id` projected out unless it's in the index. The server answers from the index alone and reads zero documents.

### 14. What does the aggregation pipeline do? Name the main stages.
It's a sequence of stages that transform a stream of documents: `$match` to filter, `$group` with accumulators like `$sum` and `$avg`, `$project` or `$addFields` to shape, `$sort`, `$limit`, `$unwind` to flatten arrays, `$lookup` to join, and `$facet` to run several sub-pipelines at once. I put `$match` first so it can use an index.

### 15. populate vs $lookup?
`populate` is Mongoose running one extra query per populated path (with `$in`) and merging the results in the app. `$lookup` joins inside the database in one aggregation and can filter, sort and group the joined data. Fetching references one by one in a loop is the N+1 problem.

### 16. What does lean() do?
It makes Mongoose return plain JavaScript objects instead of full documents: faster and lighter for read-only work, but without `save`, virtuals, getters or change tracking.

### 17. Does MongoDB support transactions?
Yes, multi-document ACID transactions since 4.0, on replica sets and sharded clusters, not on a standalone server. A single-document write is always atomic, so a good document design avoids most transactions. With the driver I use `session.withTransaction` and pass the session to every operation.

### 18. How do you paginate a large collection?
Skip and limit work for small data and page-number UIs, but skip still walks every skipped entry, so deep pages get slow and pages shift when new data arrives. For APIs and infinite scroll I use keyset pagination: filter after the last item's sort values, with `_id` as a tie-breaker, and an index on the sort keys.

### 19. How can you enforce a schema in MongoDB?
In the database with a `$jsonSchema` validator on the collection (required fields, types, ranges, enums; bad writes fail with DocumentValidationFailed), and in the app with Mongoose schemas or zod. The database rule also protects against other clients and scripts.

### 20. What are replica sets and sharding?
A replica set is a group of mongod servers with one primary for writes and secondaries that copy its data, giving automatic failover and optional reads from secondaries. Sharding splits a collection across several replica sets by a shard key, so data and load scale horizontally; a good shard key has high cardinality and spreads writes evenly.

### 21. What are read and write concerns?
A write concern says how many members must acknowledge a write (`w: 1`, `w: 'majority'`) before it counts as done; a read concern says how durable the data you read must be (`local`, `majority`, `snapshot`). Majority on both protects against reading or losing writes that get rolled back after a failover.
