---
id: grouping
title: Grouping
order: 3
minutes: 9
interviewWeight: 3
topics: [sql, postgresql]
---

## step group-by
title: GROUP BY and aggregates
kind: code
lang: sql
check: result
minutes: 5

### concept
**Aggregate functions** turn many rows into one value: `COUNT`, `SUM`, `AVG`, `MIN`, `MAX`.

```sql
SELECT COUNT(*) AS orders, SUM(total) AS revenue, ROUND(AVG(total), 2) AS avg_order
FROM orders;
```

`GROUP BY` makes **one result row per group**:

```sql
SELECT status, COUNT(*) AS orders
FROM orders
GROUP BY status;
```

The golden rule: every column in `SELECT` must be **inside an aggregate** or **in the GROUP BY**. Otherwise the database does not know which value to show. (PostgreSQL allows other columns of a table when you group by its primary key. Old MySQL without `ONLY_FULL_GROUP_BY` returned a random value: a famous bug source.)

More useful aggregates:
- `COUNT(DISTINCT customer_id)`: count different values.
- `string_agg(name, ', ')` and `array_agg(name)`: collect values into one string or array (MySQL: `GROUP_CONCAT`).
- `COUNT(*) FILTER (WHERE status = 'paid')`: count only some rows (PostgreSQL). Portable form: `SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END)`.
- `GROUP BY ROLLUP (a, b)`: adds subtotal rows.

### interview
GROUP BY collapses rows into one row per group, and every selected column must be grouped or aggregated. COUNT(*) counts rows, COUNT(col) skips NULLs, COUNT(DISTINCT col) counts unique values. In Postgres I use FILTER for conditional aggregates.

### task
For each order `status`, show the number of orders and the total revenue. Columns: `status`, `orders`, `revenue` (sum of `total`).

### hints
1. `SELECT status, COUNT(*) AS orders, SUM(total) AS revenue FROM orders GROUP BY status`.

## step having
title: HAVING vs WHERE
kind: code
lang: sql
check: result ordered
minutes: 4

### concept
- `WHERE` filters **rows**, before grouping.
- `HAVING` filters **groups**, after grouping. It can use aggregates.

```sql
SELECT customer_id, COUNT(*) AS orders
FROM orders
WHERE status = 'paid'          -- row filter: only paid orders are counted
GROUP BY customer_id
HAVING COUNT(*) > 200          -- group filter: only big customers
ORDER BY orders DESC;
```

You **cannot** write `WHERE COUNT(*) > 200`: WHERE runs before the groups exist.

Performance tip: if a condition does not need an aggregate, put it in `WHERE`. Then fewer rows are grouped.

### interview
WHERE filters rows before GROUP BY, HAVING filters groups after it, so aggregates can only be used in HAVING. If a filter doesn't need an aggregate, I put it in WHERE so less data is grouped.

### task
Find customers with **more than 100 `shipped` orders**. Columns: `customer_id`, `shipped_orders`. Order by `shipped_orders` descending, then `customer_id`.

### hints
1. Add `WHERE status = 'shipped'` before GROUP BY and `HAVING COUNT(*) > 100` after it.
