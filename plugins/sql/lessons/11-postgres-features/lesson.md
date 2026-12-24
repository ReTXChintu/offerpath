---
id: postgres-features
title: PostgreSQL features
order: 11
minutes: 21
interviewWeight: 2
topics: [sql, postgresql]
---

## step jsonb
title: JSONB
kind: code
lang: sql
check: result
minutes: 6

### concept
`JSONB` stores JSON in a **binary, parsed** form: fast to query, can be indexed. (`JSON` keeps the exact text, including key order and duplicates; you almost always want JSONB.)

Our `orders.metadata` looks like `{"channel": "app", "coupon": "NEWYEAR"}`.

| Operator | Meaning | Example | Result type |
|---|---|---|---|
| `->` | get a field as JSON | `metadata -> 'channel'` | `"app"` (jsonb, with quotes) |
| `->>` | get a field as **text** | `metadata ->> 'channel'` | `app` (text) |
| `#>>` | get by path as text | `attrs #>> '{tags,0}'` | `sale` |
| `@>` | **contains** | `metadata @> '{"coupon":"NEWYEAR"}'` | boolean |
| `?` | key exists | `metadata ? 'gift'` | boolean |

```sql
SELECT id, metadata ->> 'channel' AS channel, (metadata ->> 'gift')::boolean AS gift
FROM orders
WHERE metadata ? 'gift'
LIMIT 5;
```

Build and change JSON: `jsonb_build_object('a', 1)`, `jsonb_set(doc, '{a}', '2')`, `doc || '{"b": 3}'` (merge), `doc - 'key'` (remove), `jsonb_array_elements(arr)` (array to rows), `jsonb_agg(row)` (rows to array).

### Indexing JSONB with GIN
```sql
CREATE INDEX orders_metadata_gin ON orders USING GIN (metadata);
EXPLAIN SELECT COUNT(*) FROM orders WHERE metadata @> '{"coupon": "NEWYEAR"}';
-- Bitmap Index Scan on orders_metadata_gin
```
A GIN index helps `@>`, `?`, `?|`, `?&`. For one field compared with `=`, a B-tree **expression** index is smaller: `CREATE INDEX ON orders ((metadata ->> 'channel'));`

When to use JSONB: flexible attributes, data from external APIs, settings. Don't put core relational data (that you join and constrain) in JSON: you lose FKs, types and good statistics.

### interview
I use JSONB for semi-structured data. `->` returns JSON and `->>` returns text; `@>` checks containment and can use a GIN index. For one hot key I prefer a B-tree expression index. I keep core relational fields as real columns so I keep constraints and good planner statistics. Coming from MongoDB, JSONB gives me document flexibility inside a relational database.

### task
For orders that used the coupon **NEWYEAR**, count orders **per channel**. Columns: `channel` (as plain text, e.g. `app`) and `orders`.

### hints
1. `->` returns JSON (`"app"` with quotes). Use `->>` to get text. For the filter, `metadata @> '{"coupon": "NEWYEAR"}'` is the index-friendly way.

## step views
title: Views and materialized views
kind: code
lang: sql
check: script
minutes: 5

### concept
A **view** is a saved query with a name. It stores **no data**: every time you select from it, the query runs again.

```sql
CREATE VIEW customer_spend AS
SELECT c.id, c.name, COALESCE(SUM(o.total), 0) AS spend
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id AND o.status IN ('paid', 'shipped')
GROUP BY c.id, c.name;

SELECT * FROM customer_spend ORDER BY spend DESC LIMIT 5;
```

Why: hide complex joins, give a stable API to reporting tools, limit which columns a user can see (permissions).

A **materialized view** stores the **result** on disk, like a cached table. Reads are fast, but the data is only as fresh as the last refresh:

```sql
CREATE MATERIALIZED VIEW status_counts AS
SELECT status, COUNT(*) AS n FROM orders GROUP BY status;

REFRESH MATERIALIZED VIEW status_counts;                 -- recompute (blocks reads)
-- REFRESH MATERIALIZED VIEW CONCURRENTLY status_counts;  -- no blocking, needs a UNIQUE index on it
```

You can add indexes to a materialized view. Typical use: dashboards and heavy reports refreshed every few minutes (by cron or `pg_cron`).

MySQL has views but **no materialized views** (you build a summary table and refresh it yourself).

### interview
A view is a stored query, always fresh but computed on every read. A materialized view stores the result, so reads are fast but stale until REFRESH; with a unique index I can refresh CONCURRENTLY without blocking readers. I use them for dashboards and expensive aggregates. MySQL has no materialized views.

### task
Create a **materialized view** named `monthly_revenue` with columns `month` (DATE, first day of the month) and `revenue` (sum of `total`), counting only `paid` and `shipped` orders, over all months.

### hints
1. A normal view recomputes every time. Write `CREATE MATERIALIZED VIEW monthly_revenue AS ...` with the same query.

## step pagination
title: Pagination: OFFSET vs keyset
kind: code
lang: sql
check: result ordered
minutes: 5

### concept
### OFFSET pagination
```sql
SELECT id, created_at, total FROM orders
ORDER BY created_at, id
LIMIT 10 OFFSET 50000;   -- page 5001
```
Simple, supports "jump to page N". But the database still **reads and throws away** 50,000 rows: deep pages get slow. And if rows are inserted while the user pages, rows **shift**: duplicates or skipped rows.

### Keyset (cursor / seek) pagination
Remember the **last row** of the current page and ask for rows **after it**:

```sql
SELECT id, created_at, total FROM orders
WHERE (created_at, id) > ('2026-06-01 12:00:00', 74500)   -- row comparison: last seen values
ORDER BY created_at, id
LIMIT 10;
```
With an index on `(created_at, id)` every page is equally fast, and inserts don't shift pages. The `id` makes the sort **unique** (two orders can share a timestamp).

Cost: no "jump to page 500", only next/previous. This is what infinite scroll and most APIs (cursor-based, like GraphQL Relay connections) use. The client gets an opaque cursor, e.g. base64 of `created_at,id`.

Total count is expensive on big tables too: show "more results" or use an estimate (`pg_class.reltuples`).

### interview
OFFSET pagination reads and discards all skipped rows, so deep pages are slow and rows shift when data changes. Keyset pagination filters after the last seen sort key, with a unique tie-breaker like id and a matching index, so every page is fast and stable. The trade-off is no random page jumps.

### task
The previous page ended at the order with `created_at = '2026-06-01 12:00:00'` and `id = 74500` (the sort is `created_at, id`). Return the **next 10 orders** using **keyset** pagination. Columns: `id`, `created_at`, `total`. Order by `created_at`, `id`.

### hints
1. `WHERE (created_at, id) > ('2026-06-01 12:00:00', 74500) ORDER BY created_at, id LIMIT 10`.

## step full-text
title: Full-text search basics
kind: code
lang: sql
check: result ordered
minutes: 5

### concept
`LIKE '%word%'` is slow (no normal index) and dumb (no stemming, case-sensitive). PostgreSQL has built-in **full-text search**:

- `to_tsvector('english', text)`: turns text into normalized words (*lexemes*): lower case, stemmed ("charging" -> "charg"), stop words like "and" removed.
- `to_tsquery('english', 'wireless & waterproof')`: a search query with `&` (and), `|` (or), `!` (not), `:*` (prefix).
- `plainto_tsquery` / `websearch_to_tsquery`: build a query from user input safely (`"exact phrase" -word`).
- `@@`: "matches".

```sql
SELECT to_tsvector('english', 'Wireless, waterproof and fast charging.');
-- 'charg':5 'fast':4 'waterproof':2 'wireless':1

SELECT id, name, ts_rank(to_tsvector('english', description), q) AS rank
FROM products, to_tsquery('english', 'organic | kids') q
WHERE to_tsvector('english', description) @@ q
ORDER BY rank DESC
LIMIT 5;
```

Make it fast with a GIN index on the same expression (or a stored generated `tsvector` column):

```sql
CREATE INDEX products_fts ON products USING GIN (to_tsvector('english', description));
```

For typo-tolerant search use the `pg_trgm` extension; for big search products, Elasticsearch/OpenSearch. MySQL has `FULLTEXT` indexes with `MATCH ... AGAINST`.

### interview
Postgres full-text search converts text to a tsvector of stemmed lexemes and matches it against a tsquery with @@; ts_rank orders by relevance, and a GIN index on the tsvector makes it fast. It's good enough for many apps before reaching for Elasticsearch.

### task
Find products whose description contains **both** "wireless" and "waterproof" (any case). Use full-text search. Columns: `id`, `name`. Order by `id`.

### hints
1. `WHERE to_tsvector('english', description) @@ to_tsquery('english', 'wireless & waterproof')`.
