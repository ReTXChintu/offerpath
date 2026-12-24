---
id: subqueries
title: Subqueries and CTEs
order: 4
minutes: 18
interviewWeight: 3
topics: [sql, postgresql]
---

## step subqueries
title: Subqueries (scalar, IN, derived table)
kind: code
lang: sql
check: result ordered
minutes: 4

### concept
A **subquery** is a query inside another query, in brackets.

```sql
-- Scalar subquery: returns ONE value
SELECT name, price
FROM products
WHERE price > (SELECT AVG(price) FROM products);

-- IN subquery: returns a list
SELECT name FROM customers
WHERE id IN (SELECT customer_id FROM orders WHERE total > 5000);

-- Derived table: a subquery in FROM (needs an alias)
SELECT t.status, t.n
FROM (SELECT status, COUNT(*) AS n FROM orders GROUP BY status) t
WHERE t.n > 10000;
```

- A scalar subquery must return **at most one row and one column**, otherwise you get an error.
- Modern planners often turn `IN (subquery)` into a join (a semi-join), so speed is usually the same as a JOIN.

### interview
A scalar subquery returns one value, an IN subquery returns a list, and a subquery in FROM is a derived table. The Postgres planner usually rewrites IN and EXISTS subqueries as semi-joins, so I pick the form that is easiest to read.

### task
List products whose price is **above the average product price**. Columns: `name`, `price`. Order by `price` descending, then `name`.

### hints
1. Compute the average in a scalar subquery: `WHERE price > (SELECT AVG(price) FROM products)`.

## step exists-correlated
title: Correlated subqueries and EXISTS
kind: code
lang: sql
check: result ordered
minutes: 5

### concept
A **correlated** subquery uses a column of the outer query. Logically it runs **once per outer row**.

```sql
-- For each customer, the date of their latest order
SELECT c.id, c.name,
       (SELECT MAX(o.created_at) FROM orders o WHERE o.customer_id = c.id) AS last_order
FROM customers c
WHERE c.id <= 5;
```

`EXISTS (subquery)` is TRUE when the subquery returns **at least one row**. It stops at the first match, so `SELECT 1` inside is normal.

```sql
SELECT c.id, c.name
FROM customers c
WHERE EXISTS (SELECT 1 FROM orders o
              WHERE o.customer_id = c.id AND o.status = 'cancelled');
```

EXISTS vs JOIN: a JOIN with orders would repeat the customer once per cancelled order (you would need DISTINCT). EXISTS returns each customer once.

Performance: a correlated subquery in SELECT can be slow on big tables without an index on `orders.customer_id`. Often a JOIN + GROUP BY or a window function is faster.

### interview
A correlated subquery references the outer row, so conceptually it runs per row; it needs an index on the inner join column to be fast. EXISTS checks for at least one match, stops early and never duplicates outer rows, which is why I prefer it to a JOIN plus DISTINCT.

### task
List customers **from Pune** who have **at least one cancelled order**, with `id` up to 300. Columns: `id`, `name`. Order by `id`. (Each customer once!)

### hints
1. The starter repeats customers with many cancelled orders. Use `WHERE EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id AND o.status = 'cancelled')`.

## step cte
title: CTEs (WITH)
kind: code
lang: sql
check: result
minutes: 4

### concept
A **CTE** (Common Table Expression) gives a subquery a name, at the top of the query. It reads top-down like small steps.

```sql
WITH spend AS (
  SELECT customer_id, SUM(total) AS total_spent
  FROM orders
  WHERE status IN ('paid', 'shipped')
  GROUP BY customer_id
),
avg_spend AS (
  SELECT AVG(total_spent) AS avg_spent FROM spend
)
SELECT s.customer_id, s.total_spent
FROM spend s, avg_spend a
WHERE s.total_spent > 5 * a.avg_spent;
```

- One `WITH`, many CTEs separated by commas. A later CTE can use an earlier one.
- Since PostgreSQL 12, a simple CTE used once is **inlined** (optimised like a subquery). Before 12, every CTE was an "optimisation fence". You can force it with `WITH x AS MATERIALIZED (...)`.
- CTEs can also contain `INSERT/UPDATE/DELETE ... RETURNING` (data-modifying CTEs), for example to move rows to an archive table in one statement.
- MySQL supports CTEs since 8.0.

### interview
A CTE names a subquery so a complex query reads as steps. Since Postgres 12 non-recursive CTEs are inlined, so there is no performance penalty, and I can use MATERIALIZED when I want it computed once. CTEs also make recursive queries possible.

### task
Using CTEs, find customers whose total spend on `paid` and `shipped` orders is **more than 5 times the average customer spend**. Columns: `customer_id`, `total_spent`.

### hints
1. Filter `status IN ('paid','shipped')` inside the first CTE, add a second CTE with `AVG(total_spent)`, and compare.

## step recursive-cte
title: Recursive CTE (org chart)
kind: code
lang: sql
check: result
minutes: 5

### concept
`WITH RECURSIVE` walks **trees and graphs**: org charts, category trees, comment threads, bill of materials.

It has two parts joined by `UNION ALL`:
1. The **anchor**: the starting rows.
2. The **recursive part**: joins the table to the rows found so far. It repeats until it finds no new rows.

```sql
WITH RECURSIVE chain AS (
  SELECT id, name, manager_id, 0 AS level      -- anchor: the CEO
  FROM employees
  WHERE manager_id IS NULL
  UNION ALL
  SELECT e.id, e.name, e.manager_id, c.level + 1
  FROM employees e
  JOIN chain c ON e.manager_id = c.id          -- recursive part: direct reports of rows found so far
)
SELECT * FROM chain ORDER BY level, id;
```

- Cycles (A manages B, B manages A) make it loop forever. Protect with a level limit (`WHERE c.level < 20`), with `UNION` instead of `UNION ALL`, or (PG 14+) with the `CYCLE` clause.
- Also useful: build a path string: `c.path || ' > ' || e.name`.
- `generate_series(1, 10)` is a Postgres function that is often simpler than a recursive CTE for number or date lists.

### interview
A recursive CTE has an anchor and a recursive member joined with UNION ALL; it repeats until no new rows appear. I use it for hierarchies like org charts or category trees, and I guard against cycles with a depth limit or the CYCLE clause.

### task
List **everyone in Vikram Shah's team** (employee id 2), at any depth, including Vikram himself. Columns: `id`, `name`, `level` (Vikram is level 0, his direct reports level 1, and so on).

### hints
1. Anchor: `SELECT id, name, 0 AS level FROM employees WHERE id = 2`. Recursive part: `JOIN team t ON e.manager_id = t.id` with `t.level + 1`.
