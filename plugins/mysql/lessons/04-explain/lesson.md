---
id: explain
title: Reading EXPLAIN
order: 4
minutes: 13
interviewWeight: 3
topics: [mysql, explain, explain analyze, query plan, indexes, joins]
---

## step join-indexes
title: From full scan to index lookup
kind: code
lang: mysql
check: script
minutes: 8

### concept
`EXPLAIN` in front of a query shows the plan: one line per table, **in the order MySQL reads them**. You read it top to bottom, not inside-out as in PostgreSQL. The columns that matter:

| Column | Question it answers |
|---|---|
| `type` | how the table is read (below) |
| `key` | which index was chosen (`NULL` = none) |
| `rows` | about how many rows are read, **per loop** of the table above |
| `filtered` | how many percent of them survive the rest of the `WHERE` |
| `Extra` | the extra work: sorting, temporary tables |

`type`, from good to bad:

- `const`, `eq_ref`: one row, by primary or unique key;
- `ref`: a few rows with one value of an index;
- `range`: a piece of an index (`>`, `BETWEEN`, `IN`);
- `index`: the **whole** index, from end to end (not good news, although the word sounds like it);
- `ALL`: the whole table.

MySQL joins with a **nested loop**: for each row of the first table, look up the matches in the next. So the column you join on in the second table needs an index. Without one, MySQL reads the whole table (and may build a hash join, since 8.0.18).

`EXPLAIN ANALYZE` really runs the query and prints a tree with real numbers. Compare `rows=` (the guess) with `actual … rows=` (the truth). If they are far apart, the statistics are old: run `ANALYZE TABLE`.

```sql
EXPLAIN SELECT * FROM products WHERE id = 7;           -- type: const
EXPLAIN ANALYZE SELECT * FROM products WHERE stock = 0;
```

PostgreSQL and MySQL share one habit: a foreign key's **parent** is always indexed. But MySQL also makes an index on the **child** column when you declare the foreign key; PostgreSQL doesn't.

### interview
I look at type, key, rows and Extra. ALL means a full table scan, index means a full index scan, ref and range are the ones I want. MySQL joins with nested loops, so the join column of the inner table must be indexed. When the numbers look wrong I run EXPLAIN ANALYZE and compare estimated with actual rows; a big gap means stale statistics.

### task
The customer page runs this query. The tables have no index besides their primary keys:

```sql
SELECT o.id, o.created_at, i.product_id, i.quantity
FROM orders o
JOIN order_items i ON i.order_id = o.id
WHERE o.customer_id = 42;
```

It reads 120,000 rows to return 21. Create the indexes it needs, so that **neither table is read in full**. The starter has the first one; run it and look at the plan.

### hints
1. Look at the plan again after the first index: which table still has type ALL?
2. MySQL first finds the customer's orders, then for each order its items. Each of the two searches needs an index on the column it searches by.

## step read-extra
title: What is this plan telling you?
kind: predict
lang: mysql
minutes: 5
answer: 3

### concept
The words in `Extra`, and what they mean for you:

- **Using index**: answered from the index alone. The best news.
- **Using index condition**: the index finds the rows and checks more of the `WHERE` before it reads the table (index condition pushdown). Fine.
- **Using where**: rows are read, then some are thrown away. Look at `rows` and `filtered` to see how many.
- **Using filesort**: the result is sorted in a separate step. It has nothing to do with files unless it is big. Bad when there are many rows to sort for a small `LIMIT`.
- **Using temporary**: a temporary table, usually for `GROUP BY` or `DISTINCT`. Together with filesort on many rows it is a classic slow report.
- **Backward index scan**: an index read from its end, for a `DESC` order. Fine.

`possible_keys` lists the indexes MySQL thought about; `key` is the one it took. A filled `possible_keys` with `key = NULL` means: there is an index, but reading the table looked cheaper, or the comparison can't use it.

### interview
In Extra I look for Using filesort and Using temporary on many rows, and I'm happy to see Using index, which means a covering index. Rows times filtered tells me how much work is thrown away. An index in possible_keys but not in key means the optimizer found the full scan cheaper, or that the condition can't use the index.

### task
The orders screen got slow after a release. This is its plan (shortened):

| table | type | possible_keys | key | rows | filtered | Extra |
|---|---|---|---|---|---|---|
| orders | ALL | NULL | NULL | 30000 | 10.00 | Using where; Using filesort |

The query has `WHERE status = 'pending' ORDER BY created_at DESC LIMIT 20`. Which sentence is right?

### choices
1. The server sorts a file on disk, so it needs a faster disk
2. MySQL reads 20 rows, because of the `LIMIT`
3. There is an index on `status`, but MySQL decided not to use it
4. MySQL reads all 30,000 rows, keeps about a tenth, sorts those and returns 20

### why
`ALL` with `key` NULL is a full table scan, `filtered` 10 says about one row in ten matches, and filesort means the matches are sorted afterwards. The `LIMIT` helps only at the end. An index that starts with `status` and goes on with `created_at` would find the rows already in order.
