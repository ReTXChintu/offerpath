---
id: indexes
title: Composite, covering and invisible indexes
order: 5
minutes: 21
interviewWeight: 3
topics: [mysql, composite index, leftmost prefix, covering index, prefix index, descending index, invisible index]
---

## step sort-direction
title: An index that also sorts, in both directions
kind: code
lang: mysql
check: script
minutes: 8

### concept
A **composite index** is sorted by its first column, then by the second inside equal first values, like a phone book: last name, then first name. From that come two rules, the same as in PostgreSQL:

- **Leftmost prefix**: an index on `(a, b, c)` helps searches on `a`, on `a, b` and on all three. Not on `b` alone.
- **Equality first, then the sort or range column.** After the equality columns, the entries are already in the order of the next one, so MySQL needs no sort.

An index can be read backwards, so `(status, created_at)` also serves `ORDER BY created_at DESC`. But only the **whole** order can be turned around. `ORDER BY created_at DESC, id ASC` has two directions; read either way, a normal index gives the wrong one for one of the columns, and MySQL sorts (`Using filesort`).

Since MySQL 8.0 an index can have a direction per column:

```sql
CREATE INDEX idx_stock ON products (category, stock DESC);
```

(MySQL 5.7 accepted `DESC` and ignored it.) And remember lesson 3: every InnoDB index ends with the primary key, in ascending order, whether you write it or not.

### interview
I put the equality columns first and then the sort column, so the rows come out of the index in order and there is no filesort. An index can be scanned backwards, but if the query mixes ascending and descending I need a descending index, which MySQL really supports since 8.0. In InnoDB the primary key is always the hidden last column.

### task
The support team works through pending orders, newest first; orders of the same minute go by id, lowest first:

```sql
SELECT id, created_at, total
FROM orders
WHERE status = 'pending'
ORDER BY created_at DESC, id ASC
LIMIT 20;
```

Create **one** index so that MySQL reads only the 20 rows it returns, with no filesort. The starter's index finds the pending orders, but look at its plan.

### hints
1. The columns are right. Read the ORDER BY again: do both columns go in the same direction?
2. Give the date column in the index the same direction as in the query. The id is already at the end of every index, ascending.

## step covering
title: A covering index, without INCLUDE
kind: code
lang: mysql
check: script
minutes: 6

### concept
When an index holds **every column a query uses**, MySQL never reads the table: `Extra` says **Using index**. That matters most when many rows match, because each match would cost a walk through the clustered index.

PostgreSQL adds payload columns with `INCLUDE`. MySQL has **no INCLUDE**: add the columns at the end of the key. The primary key is there for free.

```sql
-- SELECT name, price FROM products WHERE category = 'Audio'
CREATE INDEX idx_category_name_price ON products (category, name, price);
```

Two limits:

- `SELECT *` is almost never covered.
- A **prefix index**, such as `KEY (url(20))`, keeps only the first 20 characters. It saves space on long texts and is needed for `TEXT` columns, but it can't cover a query, can't sort, and if it is `UNIQUE` it compares only those 20 characters.

Don't cover everything: a wide index makes every write slower and takes memory from the others. Do it for the few queries that run all the time.

### interview
A covering index contains all columns a query needs, so MySQL answers from the index and EXPLAIN shows Using index. MySQL has no INCLUDE clause, so I append the extra columns to the key; the primary key is already in it. I use it for hot queries that match many rows, not everywhere, because wide indexes slow down writes.

### task
The month report reads about 1,300 orders through the index on `created_at`, and then jumps to the table for each of them:

```sql
SELECT status, COUNT(*) AS orders, SUM(total) AS revenue
FROM orders
WHERE created_at >= '2026-06-01' AND created_at < '2026-07-01'
GROUP BY status;
```

Change the starter's index so that the report is answered **from the index alone**, and still reads only June.

### hints
1. List every column the query touches: in the select, in the where, in the group by.
2. The date has to stay first, because the search is a range on it. The other two follow it.

## step redundant-index
title: Dropping an index without fear
kind: code
lang: mysql
check: script
minutes: 7

### concept
Every index costs: each `INSERT` writes to all of them, and they compete for the same memory. So indexes that nobody needs should go. Two kinds:

- **Redundant**: an index whose columns are the **leftmost part** of another one. `(a)` is redundant next to `(a, b)`.
- **Unused**: `sys.schema_unused_indexes` lists the ones not used since the server started. Be careful with the report that runs once a month.

Dropping is quick; building the index again on a big table, while the site is slow, is not. MySQL 8 has a safety step that PostgreSQL lacks: an **invisible** index. It is still kept up to date, but the optimizer ignores it.

```sql
ALTER TABLE products ALTER INDEX idx_name INVISIBLE;   -- instant
-- watch for a few days, then drop it, or:
ALTER TABLE products ALTER INDEX idx_name VISIBLE;     -- instant way back
```

An invisible unique index still refuses duplicates. The primary key can't be invisible.

### interview
Before I drop an index in MySQL 8 I make it invisible: the optimizer stops using it, but it stays up to date, so I can switch it back on at once if something gets slow. I look for indexes that are a leftmost prefix of another one, and for unused ones in the sys schema, keeping in mind that monthly jobs may still need them.

### task
`orders` has collected three indexes besides its primary key:

- `idx_customer` on `(customer_id)`
- `idx_customer_created` on `(customer_id, created_at)`
- `idx_status` on `(status)`

One of them is redundant. Take it out of use **without dropping it**. Finding a customer's orders, and sorting them by date, must stay as fast as it is now.

### hints
1. For which of the three does another index start with exactly the same columns?
2. The shorter of the two is the one the longer can replace, not the other way round.
