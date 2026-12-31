---
id: slow-queries
title: Fixing slow queries
order: 6
minutes: 27
interviewWeight: 3
topics: [mysql, slow query, sargable, implicit conversion, functional index, union, pagination, keyset]
---

## step type-conversion
title: An index that is ignored because of a missing quote
kind: code
lang: mysql
check: script
minutes: 6

### concept
**Finding the slow query** comes first. MySQL can write every query that takes longer than `long_query_time` to the **slow query log**, with `Rows_examined` and `Rows_sent`. Many rows examined for few rows sent is a missing or unused index. `sys.statement_analysis` gives the totals per kind of query.

One cause is special to MySQL. PostgreSQL refuses to compare a text with a number. MySQL **converts, silently**: for a text column and a number, it turns **the column of every row** into a number.

```sql
-- products.code is VARCHAR and has an index
SELECT * FROM products WHERE code = 1234;     -- converts every code: full scan
SELECT * FROM products WHERE code = '1234';   -- index lookup
```

The index is sorted as text, so it is useless for the first query. It can even be wrong: `'1234abc' = 1234` is true.

The other way round is harmless: an `INT` column compared with `'1234'` converts only the constant.

From Node this happens easily: `db.query('… WHERE phone = ?', [9010007919])` with a **number** makes the slow version. Pass a string for a text column.

### interview
If a text column is compared with a number, MySQL converts the column for every row, so it can't use the index and does a full scan. PostgreSQL would raise an error; MySQL just gets slow. I see it in EXPLAIN as an index in possible_keys but not in key, and I fix the parameter's type in the code.

### task
Support looks customers up by phone. `customers.phone` is a `VARCHAR(20)` with an index, `idx_phone`, and still this query reads all 5,000 customers. Fix the query so that it uses the index and returns the same customer.

### hints
1. Compare the type of the column with the type of the value in the query.
2. In the plan the index is a possible key but not the chosen one. The value has to become a text, not the column a number.

## step functional-index
title: An index on an expression
kind: code
lang: mysql
check: script
minutes: 6

### concept
A function around a column hides it from a normal index: `WHERE YEAR(created_at) = 2026` has to compute the year of every row. The first choice is always to **rewrite the query** so that the column stands alone:

```sql
WHERE created_at >= '2026-01-01' AND created_at < '2027-01-01'
```

If you can't change the query (an ORM or an old app writes it), index the expression. MySQL has this since 8.0.13. The expression needs its **own pair of brackets**:

```sql
CREATE INDEX idx_email_domain ON customers ((SUBSTRING_INDEX(email, '@', -1)));
```

MySQL keeps it as a hidden generated column. The query has to use **the same expression**, and its type matters too.

What MySQL does **not** have is PostgreSQL's partial index (`CREATE INDEX … WHERE …`). And you need no index on `LOWER(email)`: the default collation ignores case, so drop the `LOWER()` instead.

### interview
A function on an indexed column makes the index useless, so I rewrite the condition as a range on the bare column. If I can't touch the query, MySQL 8 has functional indexes: I index the expression itself, in double brackets. MySQL has no partial indexes, which I would use for this kind of thing in PostgreSQL.

### task
An old report tool sends this query and nobody can change it:

```sql
SELECT COUNT(*) AS orders, SUM(total) AS revenue
FROM orders
WHERE DATE(created_at) = '2026-03-15';
```

It reads all 30,000 orders. Make it read only the orders of that day. The starter shows the first idea most people have.

### hints
1. The index has to contain what the query compares: the day, not the full date and time.
2. Index the same function call as in the where clause, and mind the extra pair of brackets.

## step or-to-union
title: OR across two tables
kind: code
lang: mysql
check: script
minutes: 7

### concept
`OR` between two columns of **one** table is often fine: MySQL can read two indexes and merge the results (`type: index_merge`). `OR` across **two tables of a join** is different. MySQL must start with one table, and there no single condition decides whether a row is needed: a customer may match by email, or because of an order. So it reads one of them completely.

Split the query into two that each have a good index, and put the results together:

```sql
SELECT … WHERE t.a = 1      -- fast on its own
UNION                       -- both, without duplicates
SELECT … WHERE u.b = 2;     -- fast on its own
```

`UNION` removes duplicate rows; a row that matches both sides comes back once, as with `OR`. `UNION ALL` is cheaper because it doesn't look for duplicates, and right only when the two sides can't overlap.

### interview
An OR over columns of different tables can't be answered from one index, and MySQL ends up scanning a table. I rewrite it as a UNION of two queries that each use their own index. I use UNION and not UNION ALL when a row could match both sides, because OR would return it only once.

### task
The search box of the back office takes an order number **or** a customer's email:

```sql
SELECT o.id, o.customer_id, o.total
FROM orders o
JOIN customers c ON c.id = o.customer_id
WHERE o.id = 1234 OR c.email = 'jonas.haddad77@example.com';
```

There are indexes on `customers (email)` and `orders (customer_id)`, but the query reads more than 5,000 rows. Rewrite it so it returns the same rows and reads fewer than 100. Order 1234 must not appear twice if it is one of Jonas's own orders.

### hints
1. Each half of the condition is fast on its own. Write it as two queries.
2. Only one of the two halves needs the customers table.
3. There are two ways to stack the results. One of them removes duplicates.

## step keyset
title: "Pagination: the page after this row"
kind: code
lang: mysql
check: script
minutes: 8

### concept
`LIMIT 20 OFFSET 12000` reads 12,020 rows and throws 12,000 away. Page 1 is fast, page 600 is slow, and when a new order arrives, rows move between pages. **Keyset pagination** (also called cursor or seek) starts **after the last row you showed**, so every page costs the same.

Two orders can have the same time, so the sort needs a tie-breaker, usually the id, and the cursor holds both values.

In PostgreSQL you write a row comparison, and it uses the index:

```sql
WHERE (stock, id) < (15, 88)
```

**MySQL understands this and gives the right rows, but it does not use the index to find the start.** It walks from the top of the index until the condition becomes true. That is the `OFFSET` problem again, hidden. Spell it out instead, with the first column bounded on its own:

```sql
WHERE stock <= 15 AND (stock < 15 OR id < 88)
```

What you give up: there is no "jump to page 37", only next and previous.

### interview
OFFSET reads and discards all the rows before the page, so deep pages get slow and rows shift when new data arrives. With keyset pagination I continue after the last row's sort key plus the id as a tie-breaker, on a matching index. In MySQL I write out the comparison instead of using a tuple, because the optimizer doesn't use the index range for a tuple with less than.

### task
The orders list shows the newest first, 20 per page: `ORDER BY created_at DESC, id DESC`, with an index on `(created_at, id)`. The last row on the current page was order **18943** from **2026-03-15 11:20:00**. Two other orders have that same time.

Write the query for the next page: `id`, `created_at` and `total`. It must read only about as many rows as it returns. The starter gives the right rows; check how many it reads.

### hints
1. The result of the starter is right, its plan is not: there is no lower or upper bound that the index could jump to.
2. Bound the date column alone first, so the index can seek. Then exclude the rows of that same minute which were already shown.
