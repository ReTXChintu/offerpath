---
id: indexes
title: Indexes and performance
order: 9
minutes: 26
interviewWeight: 3
topics: [sql, postgresql]
---

## step explain-basics
title: Indexes and reading EXPLAIN
kind: code
lang: sql
check: script
minutes: 6

### concept
An **index** is a separate sorted structure (by default a **B-tree**) that points to table rows. Like the index at the back of a book: find "customer 42" without reading every page.

```sql
CREATE INDEX orders_customer_id_idx ON orders (customer_id);
DROP INDEX orders_customer_id_idx;
```

### EXPLAIN shows the plan
```sql
EXPLAIN SELECT * FROM orders WHERE customer_id = 42;
```
Run it now: there is no index on `customer_id`, so you see a **Seq Scan** (read the whole table):

```
Seq Scan on orders  (cost=0.00..2328.00 rows=140 width=54)
  Filter: (customer_id = 42)
```

- `cost=0.00..2328.00`: estimated startup cost .. total cost (in abstract units, not ms).
- `rows=140`: how many rows the planner *expects*. Bad estimates cause bad plans; `ANALYZE` updates the statistics.
- `width`: average row size in bytes.

`EXPLAIN ANALYZE` really **runs** the query and adds real numbers: `actual time=0.02..9.8 rows=137 loops=1`. (Careful: EXPLAIN ANALYZE of a DELETE really deletes! Wrap it in BEGIN ... ROLLBACK.) `EXPLAIN (ANALYZE, BUFFERS)` also shows pages read.

### The scan types
| Plan node | What it does | When |
|---|---|---|
| **Seq Scan** | reads every row | no useful index, small table, or most rows match |
| **Index Scan** | walks the index, then fetches each row from the table | few rows match |
| **Bitmap Index Scan + Bitmap Heap Scan** | collects matching row locations first, then reads table pages in order | a medium number of rows; can combine indexes (BitmapAnd/Or) |
| **Index Only Scan** | answers from the index alone, no table visit | all needed columns are in the index (next lessons) |

Read a plan **from the most indented line up**: inner nodes run first and feed their parent.

### Index types in PostgreSQL
B-tree (default: `=`, `<`, `>`, `BETWEEN`, `ORDER BY`, `LIKE 'abc%'`), Hash (`=` only), **GIN** (JSONB, arrays, full-text), GiST (geometry, ranges), BRIN (huge tables where values follow physical order, like time).

### interview
An index is a B-tree by default that lets the database find rows without a full scan. I check with EXPLAIN, or EXPLAIN ANALYZE for real timings, and read the plan inside-out: Seq Scan reads everything, Index Scan fetches a few rows, Bitmap scans handle medium selectivity, and Index Only Scan answers from the index alone. Bad row estimates usually mean stale statistics, fixed with ANALYZE.

### task
Make this query use an index (Index Scan or Bitmap Index Scan instead of Seq Scan):

```sql
SELECT * FROM orders WHERE customer_id = 42;
```

Create the index, then run `EXPLAIN` again to see the change.

### hints
1. `CREATE INDEX orders_customer_id_idx ON orders (customer_id);` then `EXPLAIN SELECT ...` again.

## step composite-index
title: Composite indexes: column order matters
kind: code
lang: sql
check: script
minutes: 5

### concept
A **composite** (multi-column) index is sorted by the first column, then by the second inside it, like a phone book: by last name, then first name.

```sql
CREATE INDEX orders_status_created_idx ON orders (status, created_at);
```

This index helps:
- `WHERE status = 'pending'` (uses the first column: the **leftmost prefix**),
- `WHERE status = 'pending' AND created_at >= '2026-06-01'`,
- `WHERE status = 'pending' ORDER BY created_at` (already sorted: no Sort step!).

It does **not** help well with `WHERE created_at >= '2026-06-01'` alone: the dates are spread across every status, like searching a phone book by first name.

### The rule of thumb
1. Columns compared with **equality** (`=`) first.
2. Then the column used for a **range** (`>`, `<`, `BETWEEN`) or for **ORDER BY**.
3. After a range column, further columns can't be used for seeking.

An index on `(a, b)` can replace an index on `(a)`; you don't need both.

### interview
A composite index works by leftmost prefix: an index on (status, created_at) serves filters on status, or status plus created_at, and can return rows already sorted by created_at for one status. I put equality columns first and the range or sort column last.

### task
This query lists the newest pending orders. Create **one** index that fits it best (equality column first, then the range/sort column):

```sql
SELECT id, created_at
FROM orders
WHERE status = 'pending' AND created_at >= '2026-06-01'
ORDER BY created_at
LIMIT 20;
```

### hints
1. `status` is compared with `=`, `created_at` with `>=` and ORDER BY. So: `ON orders (status, created_at)`.

## step expression-partial-index
title: Expression and partial indexes
kind: code
lang: sql
check: script
minutes: 5

### concept
### Expression index
An index on `email` cannot help `WHERE lower(email) = '...'`: the index stores `email`, not `lower(email)`. Index the **expression** itself:

```sql
CREATE INDEX customers_lower_email_idx ON customers (lower(email));
-- now this can use it:
SELECT id FROM customers WHERE lower(email) = 'diya.sharma1@example.com';
```

The query must use the **same expression** as the index.

### Partial index
Index only the rows you search for. Smaller, faster, cheaper to maintain:

```sql
-- only 15% of orders are pending, and we only ever look up pending ones
CREATE INDEX orders_pending_idx ON orders (created_at) WHERE status = 'pending';

-- a "unique among active rows" rule:
-- CREATE UNIQUE INDEX one_active_cart ON carts (user_id) WHERE status = 'active';
```

The query's WHERE must imply the index condition (`status = 'pending'`) for the planner to use it.

MySQL: functional indexes exist since 8.0.13; there are no partial indexes.

### interview
If a query filters on an expression like lower(email), a plain index is useless; I create an expression index on lower(email). A partial index covers only rows matching a WHERE, like pending orders, so it is small and fast, and a partial unique index can enforce rules like one active cart per user.

### task
Login looks up customers by email, ignoring case:

```sql
SELECT id FROM customers WHERE lower(email) = 'diya.sharma1@example.com';
```

Make this query use an index.

### hints
1. Create an expression index: `CREATE INDEX customers_lower_email_idx ON customers (lower(email));`

## step covering-index
title: Covering indexes and Index Only Scan
kind: code
lang: sql
check: script
minutes: 5

### concept
A normal Index Scan finds row locations in the index, then visits the **table** (the "heap") for the other columns. If the index already holds **every column the query needs**, PostgreSQL can skip the table: an **Index Only Scan**.

```sql
-- key column: customer_id (used to search); INCLUDE: extra payload stored in the index leaves
CREATE INDEX orders_customer_total_idx ON orders (customer_id) INCLUDE (total);

EXPLAIN SELECT customer_id, total FROM orders WHERE customer_id = 42;
--  Index Only Scan using orders_customer_total_idx on orders
```

- `INCLUDE` columns are not part of the sort key, so they can't be used for searching, but they make the index "cover" the query. (PG 11+. Before that you added them as extra key columns.)
- Index Only Scan also needs the table's **visibility map** to be up to date (VACUUM does that). On a busy table you may see `Heap Fetches: N` in EXPLAIN ANALYZE.
- `SELECT *` almost never gets an index-only scan. Another reason to select only the columns you need.

MySQL InnoDB: every secondary index stores the primary key, and the table itself *is* the PK index (clustered), so "covering index" is a very common MySQL tuning term too.

### interview
A covering index contains all columns a query needs, so Postgres can do an Index Only Scan and never touch the table. I add non-search columns with INCLUDE. It also relies on the visibility map, so vacuuming matters.

### task
Make this query run as an **Index Only Scan**:

```sql
SELECT customer_id, total FROM orders WHERE customer_id = 42;
```

### hints
1. The index must also contain `total`: `CREATE INDEX ... ON orders (customer_id) INCLUDE (total);`

## step index-pitfalls
title: When indexes don't help (and what they cost)
kind: code
lang: sql
check: script
minutes: 5

### concept
An index exists, but the planner still does a Seq Scan. Common reasons:

1. **A function or calculation on the column**: `WHERE date(created_at) = '2026-03-15'`, `WHERE amount * 2 > 100`, `WHERE created_at + INTERVAL '1 day' > now()`. Rewrite so the column stands alone (*sargable*): `WHERE created_at >= '2026-03-15' AND created_at < '2026-03-16'`.
2. **Low selectivity**: `WHERE status = 'paid'` matches 50% of rows. Reading the whole table in order is cheaper than jumping around. (Roughly: an index wins when it returns a small percentage of rows.)
3. **Leading wildcard**: `LIKE '%phone'`. (Use full-text search or a `pg_trgm` GIN index.)
4. **Wrong column order** in a composite index (previous lesson).
5. **Type mismatch / implicit cast**: comparing a text column to a number.
6. **OR across different columns**: may need two indexes (BitmapOr) or a UNION.
7. **Small tables**: a Seq Scan of 3 pages beats any index.
8. **Stale statistics**: run `ANALYZE`.

### The cost of indexes
Every index makes **INSERT, UPDATE and DELETE slower** (each index must be updated too), uses disk and memory, and adds VACUUM work. An UPDATE that changes an indexed column can't use Postgres' fast "HOT" update. So: index what your queries need, and drop unused indexes (`pg_stat_user_indexes.idx_scan = 0`).

### interview
An index is skipped when the column is wrapped in a function, when the filter matches a large share of rows, with leading-wildcard LIKE, or with a type mismatch. I rewrite predicates to be sargable, for example a date range instead of date(column). Indexes aren't free: each one slows writes and uses space, so I add them for real query patterns and drop unused ones.

### task
The starter creates an index on `created_at`, but the query wraps the column in `date()`, so the index is not used. **Rewrite the query** so it returns the same rows (`id`, `total` of orders on 2026-03-15) **and** uses the index. Keep the `CREATE INDEX` line.

### hints
1. Use a half-open range: `WHERE created_at >= '2026-03-15' AND created_at < '2026-03-16'`. Try `EXPLAIN` in front of both versions.
