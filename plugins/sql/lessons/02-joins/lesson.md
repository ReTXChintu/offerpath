---
id: joins
title: Joins
order: 2
minutes: 24
interviewWeight: 3
topics: [sql, postgresql]
---

## step inner-join
title: INNER JOIN
kind: code
lang: sql
check: result ordered
minutes: 5

### concept
A **join** combines rows from two tables using a condition, usually *foreign key = primary key*.

```sql
SELECT o.id, o.status, c.name
FROM orders o                          -- o is an alias (a short name)
JOIN customers c ON c.id = o.customer_id
WHERE o.id <= 3;
```

`JOIN` means `INNER JOIN`: it keeps only rows that **have a match on both sides**. An order whose customer does not exist would disappear.

You can join many tables in one query:

```sql
SELECT o.id AS order_id, p.name AS product, oi.quantity
FROM orders o
JOIN order_items oi ON oi.order_id = o.id
JOIN products p     ON p.id = oi.product_id
WHERE o.id = 1;
```

- Always give tables an alias and prefix columns (`o.id`, `c.id`) when two tables have the same column name.
- `USING (col)` is a short form when both columns have the same name.
- Forgetting the `ON` condition makes a **cross join** (every row times every row). 100k × 100k rows = 10 billion: the query hangs. (This playground stops queries after 10 seconds.)

### Join algorithms (good interview bonus)
The planner picks one of: **Nested Loop** (small inputs, or an index on the inner side), **Hash Join** (build a hash table on the smaller side; great for big equality joins), **Merge Join** (both sides sorted). You see the choice in `EXPLAIN`.

### interview
An INNER JOIN keeps only rows that match on both sides. I join on the foreign key to the primary key and always alias tables. A missing join condition gives a cartesian product. Postgres can run a join as a nested loop, hash join or merge join, and EXPLAIN shows which.

### task
For orders with `id` from **1 to 5**, show `order_id`, `customer_name` and `status`. Order by `order_id`.

### hints
1. `JOIN customers c ON c.id = o.customer_id`, then select `o.id AS order_id, c.name AS customer_name, o.status`.

## step left-join
title: LEFT JOIN
kind: code
lang: sql
check: result
minutes: 5

### concept
`LEFT JOIN` keeps **every row of the left table**. When there is no match on the right, the right columns are `NULL`.

```sql
SELECT c.name AS category, p.name AS product
FROM categories c
LEFT JOIN products p ON p.category_id = c.id
WHERE c.name IN ('Garden', 'Books');
```

The category **Garden** has no products, so it appears once with `product = NULL`. With an INNER JOIN it would disappear.

### The classic trap: a filter in WHERE turns a LEFT JOIN into an INNER JOIN

```sql
-- Wrong: WHERE p.price > 100 removes the NULL rows (NULL > 100 is unknown)
SELECT c.name, p.name FROM categories c
LEFT JOIN products p ON p.category_id = c.id
WHERE p.price > 100;

-- Right: put the filter on the right table into ON
SELECT c.name, p.name FROM categories c
LEFT JOIN products p ON p.category_id = c.id AND p.price > 100;
```

### Counting with LEFT JOIN
Use `COUNT(p.id)`, not `COUNT(*)`. `COUNT(*)` counts the NULL row too and gives 1 instead of 0.

### interview
LEFT JOIN keeps all rows from the left table and fills the right side with NULLs when nothing matches. A condition on the right table in WHERE turns it back into an inner join, so that condition goes into ON. When I count children after a LEFT JOIN, I count a column of the child, not *.

### task
Show **every category** with the **number of products** in it, including categories with 0 products. Columns: `category` and `products`.

### hints
1. Change `JOIN` to `LEFT JOIN` and count `p.id` instead of `*`, so Garden shows 0.

## step full-join
title: RIGHT and FULL OUTER JOIN
kind: code
lang: sql
check: result
minutes: 5

### concept
- `RIGHT JOIN` is a LEFT JOIN from the other side: keep every row of the **right** table. People usually swap the tables and write a LEFT JOIN instead, because it reads easier.
- `FULL OUTER JOIN` keeps **all rows from both sides**. Missing sides are NULL.

```sql
SELECT c.name AS category, p.name AS product
FROM categories c
FULL JOIN products p ON p.category_id = c.id
WHERE c.id IS NULL OR p.id IS NULL;   -- only the rows with no partner
```

In our data, 5 products have no category (`category_id IS NULL`) and the category Garden has no products. A FULL JOIN shows both kinds.

Use cases: comparing two lists (what is only in A, only in B), data reconciliation, merging two reports by date.

- **CROSS JOIN**: every row with every row. Useful on purpose for small lists (e.g. all sizes × all colours) or with `generate_series` for calendars.
- MySQL has **no FULL JOIN**. You fake it with `LEFT JOIN ... UNION ... RIGHT JOIN`.

### interview
RIGHT JOIN is a mirrored LEFT JOIN, I rarely use it. FULL OUTER JOIN keeps unmatched rows from both sides, which is great for reconciliation: 'which rows exist only in A or only in B'. MySQL doesn't support FULL JOIN, you emulate it with a UNION of a LEFT and a RIGHT join.

### task
Show the rows that have **no partner on the other side**: products without a category and categories without products. Columns: `category` (category name) and `product` (product name).

### hints
1. A LEFT JOIN only finds one side. Use `FULL JOIN` and keep rows where `c.id IS NULL OR p.id IS NULL`.

## step self-join
title: Self join
kind: code
lang: sql
check: result
minutes: 4

### concept
A **self join** joins a table to itself. You need two different aliases.

The `employees` table has `manager_id`, which points to another employee. To show each employee with their manager's name:

```sql
SELECT e.name AS employee, m.name AS manager
FROM employees e
LEFT JOIN employees m ON m.id = e.manager_id
ORDER BY e.id;
```

LEFT JOIN keeps the CEO, who has no manager (`manager_id IS NULL`).

Other self-join uses: pairs of rows (products bought together), comparing a row to the previous one (before window functions existed), finding duplicates.

### interview
A self join is a normal join where both sides are the same table, with two aliases. The classic example is employees and managers in one table via manager_id. I use a LEFT JOIN so the top manager, with a NULL manager_id, is not lost.

### task
Classic interview question: find **employees who earn more than their manager**. Columns: `employee`, `salary`, `manager`, `manager_salary`.

### hints
1. `JOIN employees m ON m.id = e.manager_id` and filter with `WHERE e.salary > m.salary`.

## step anti-join
title: Anti-join: rows with no match
kind: code
lang: sql
check: result ordered
minutes: 5

### concept
"Customers who never ordered", "products never sold": this is an **anti-join**. Three ways:

```sql
-- 1. LEFT JOIN ... IS NULL
SELECT c.id, c.name
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.id IS NULL;

-- 2. NOT EXISTS (usually the best: clear, NULL-safe, the planner makes an anti-join)
SELECT c.id, c.name
FROM customers c
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);

-- 3. NOT IN (careful!)
SELECT c.id, c.name
FROM customers c
WHERE c.id NOT IN (SELECT customer_id FROM orders);
```

### Why NOT IN is dangerous
`x NOT IN (1, 2, NULL)` means `x <> 1 AND x <> 2 AND x <> NULL`. The last part is UNKNOWN, so the whole thing is never TRUE: **zero rows**. If the subquery column can contain NULL, NOT IN silently returns nothing.

```sql
SELECT 5 NOT IN (1, 2, NULL) AS result;   -- NULL, not true
```

The opposite, a **semi-join** ("customers who have at least one order"), is `EXISTS` or `IN`.

### interview
For 'rows without a match' I use NOT EXISTS. It is NULL-safe and Postgres turns it into an anti-join. LEFT JOIN ... WHERE right.id IS NULL works too. I avoid NOT IN with a subquery, because one NULL in the subquery makes the result empty.

### task
List the **products that were never ordered** (no row in `order_items`). Columns: `id`, `name`. Order by `id`.

### hints
1. `WHERE NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.product_id = p.id)`.
