---
id: basics
title: Basics
order: 1
minutes: 15
interviewWeight: 2
topics: [sql, postgresql]
---

## step select-basics
title: SELECT, WHERE, ORDER BY, LIMIT
kind: code
lang: sql
check: result ordered
minutes: 5

### concept
A query asks the database for rows. The basic shape is always the same:

```sql
SELECT name, price          -- which columns
FROM products               -- which table
WHERE price > 100           -- which rows (a filter)
ORDER BY price DESC         -- sort (ASC is the default)
LIMIT 5;                    -- how many rows
```

- `SELECT *` gives all columns. In real code, name the columns you need: it is faster and safer when the table changes.
- `AS` gives a column a new name: `SELECT price * 1.18 AS price_with_tax FROM products;`
- Without `ORDER BY`, the row order is **not guaranteed**. Never trust it.
- When two rows have the same sort value, add a second sort column (a *tie-breaker*), for example `ORDER BY price DESC, id`. Then the result is stable.

### The order SQL really runs in
You write `SELECT` first, but the database runs it in this order:

1. `FROM` / `JOIN` (get the rows)
2. `WHERE` (filter rows)
3. `GROUP BY` (make groups)
4. `HAVING` (filter groups)
5. `SELECT` (pick and compute columns)
6. `ORDER BY` (sort)
7. `LIMIT` / `OFFSET` (cut)

This explains many errors. For example, you cannot use a `SELECT` alias inside `WHERE`, because `WHERE` runs before `SELECT`. (You *can* use it in `ORDER BY`.)

### interview
SQL is declarative: I say *what* I want, and the planner decides *how*. The logical order is FROM, WHERE, GROUP BY, HAVING, SELECT, ORDER BY, LIMIT. Without ORDER BY the order of rows is not guaranteed, so I always sort when order matters, with a tie-breaker.

### task
Show `name` and `price` of the **5 most expensive products in category 2** (Books). Most expensive first. If two prices are equal, sort by `name`.

### hints
1. Filter with `WHERE category_id = 2`, sort with `ORDER BY price DESC, name`, then `LIMIT 5`.

## step null-logic
title: NULL and three-valued logic
kind: code
lang: sql
check: result ordered
minutes: 5

### concept
`NULL` means **unknown** (or "no value"). It is not 0 and not an empty string.

Any comparison with NULL gives NULL (unknown), not true or false:

```sql
SELECT NULL = NULL   AS a,   -- NULL (not true!)
       NULL <> 1     AS b,   -- NULL
       NULL IS NULL  AS c,   -- true
       1 + NULL      AS d;   -- NULL
```

So SQL has **three** truth values: TRUE, FALSE and UNKNOWN. `WHERE` keeps a row only when the condition is TRUE. UNKNOWN rows are dropped.

- Test for NULL with `IS NULL` / `IS NOT NULL`. Never `= NULL`.
- `COALESCE(a, b, c)` returns the first value that is not NULL: `COALESCE(city, 'Unknown')`.
- `NULLIF(a, b)` returns NULL when a = b. Useful to avoid division by zero: `total / NULLIF(count, 0)`.
- `IS DISTINCT FROM` is a NULL-safe `<>`: `NULL IS DISTINCT FROM 1` is true.
- Aggregates skip NULLs: `COUNT(phone)` counts only rows that have a phone. `COUNT(*)` counts all rows.
- `NOT IN (subquery)` returns nothing if the subquery has a NULL. (More in the anti-join lesson.)

```sql
SELECT COUNT(*) AS all_customers, COUNT(phone) AS with_phone, COUNT(city) AS with_city
FROM customers;
```

### interview
NULL means unknown, so `x = NULL` is never true; I use `IS NULL`. SQL uses three-valued logic and WHERE keeps only TRUE rows. COUNT(*) counts rows, COUNT(column) skips NULLs. COALESCE gives a default value. And NOT IN with a NULL in the list returns no rows, so I prefer NOT EXISTS.

### task
List `id`, `name` and `city` of customers who **have no phone** (phone is NULL), only customers with `id <= 40`. Show the city as `'Unknown'` when it is NULL (keep the column name `city`). Order by `id`.

### hints
1. Use `phone IS NULL`. For the city use `COALESCE(city, 'Unknown') AS city`.

## step filtering
title: Filtering: IN, BETWEEN, LIKE, DISTINCT
kind: code
lang: sql
check: result ordered
minutes: 5

### concept
Useful tools for `WHERE`:

```sql
SELECT id, name, price FROM products
WHERE category_id IN (1, 5)            -- one of a list
  AND price BETWEEN 50 AND 500         -- inclusive: 50 <= price <= 500
  AND name LIKE 'Smart%'               -- % = any text, _ = one character
ORDER BY id;
```

- `LIKE` is case-sensitive. PostgreSQL has `ILIKE` for case-insensitive matching. (MySQL's `LIKE` is usually case-insensitive because of its default collation.)
- `LIKE 'abc%'` can use a B-tree index (with the right operator class). `LIKE '%abc'` (leading `%`) cannot.
- `AND` binds stronger than `OR`. Use brackets: `WHERE (a OR b) AND c`.
- `DISTINCT` removes duplicate rows from the result: `SELECT DISTINCT city FROM customers;`
- PostgreSQL also has `DISTINCT ON (col)`: keep the first row for each value (with `ORDER BY`). Handy for "latest order per customer".

```sql
SELECT DISTINCT ON (customer_id) customer_id, id AS last_order_id, created_at
FROM orders
WHERE customer_id <= 5
ORDER BY customer_id, created_at DESC;
```

### interview
IN is a short form of many ORs, BETWEEN is inclusive on both ends, LIKE is case-sensitive in Postgres so I use ILIKE or lower(). A leading wildcard cannot use a normal index. DISTINCT removes duplicate rows, and Postgres has DISTINCT ON for 'first row per group'.

### task
Find products whose name **starts with `Smart`**, with price **between 50 and 1500** (inclusive), in category **1 or 5**. Show `id`, `name`, `price`, `category_id`. Order by `id`.

### hints
1. Three conditions joined with AND: `name LIKE 'Smart%'`, `price BETWEEN 50 AND 1500`, `category_id IN (1, 5)`.
