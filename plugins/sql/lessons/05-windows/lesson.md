---
id: windows
title: Window functions
order: 5
minutes: 28
interviewWeight: 3
topics: [sql, postgresql]
---

## step window-basics
title: Window functions: the idea
kind: code
lang: sql
check: result
minutes: 5

### concept
A **window function** computes a value over a set of rows *related to the current row*, but **keeps every row**. GROUP BY collapses rows; a window does not.

```sql
SELECT name, department, salary,
       AVG(salary) OVER (PARTITION BY department) AS dept_avg,
       salary - AVG(salary) OVER (PARTITION BY department) AS diff
FROM employees;
```

The `OVER (...)` part defines the window:
- `PARTITION BY dept`: split rows into groups (like GROUP BY, but rows stay).
- `ORDER BY x`: order inside each partition (needed for ranking, running totals, LAG/LEAD).
- A **frame** (`ROWS BETWEEN ...`): which rows around the current row are used. Covered in the running totals lesson.

`OVER ()` with nothing inside = the whole result is one window: `COUNT(*) OVER ()` puts the total row count on every row.

You can reuse a window with `WINDOW w AS (PARTITION BY department)` and `OVER w`.

Window functions run **after** WHERE/GROUP BY/HAVING. So you cannot filter on them in WHERE; wrap the query in a subquery or CTE first.

### interview
Window functions compute over related rows without collapsing them, unlike GROUP BY. PARTITION BY splits into groups, ORDER BY orders inside the group, and the frame says which rows are included. They run after WHERE and GROUP BY, so to filter on them I use a subquery or CTE.

### task
Show each employee with their department's average salary. Columns: `name`, `department`, `salary`, `dept_avg` (rounded to 2 decimals with `ROUND(..., 2)`).

### hints
1. `ROUND(AVG(salary) OVER (PARTITION BY department), 2) AS dept_avg` keeps every employee row.

## step ranking
title: ROW_NUMBER vs RANK vs DENSE_RANK
kind: code
lang: sql
check: result ordered
minutes: 4

### concept
Three ranking functions. They differ only when there are **ties**:

| salary | ROW_NUMBER | RANK | DENSE_RANK |
|---|---|---|---|
| 200 | 1 | 1 | 1 |
| 150 | 2 | 2 | 2 |
| 150 | 3 | 2 | 2 |
| 120 | 4 | **4** | **3** |

- `ROW_NUMBER()`: always 1, 2, 3, 4. Ties get different numbers (in a random order unless you add a tie-breaker).
- `RANK()`: ties share a rank, then it **skips** (1, 2, 2, 4). Like a sports race.
- `DENSE_RANK()`: ties share a rank, **no gaps** (1, 2, 2, 3).

```sql
SELECT name, department, salary,
       ROW_NUMBER() OVER (PARTITION BY department ORDER BY salary DESC) AS rn
FROM employees;
```

Also good to know: `NTILE(4)` (quartiles), `PERCENT_RANK()`, `CUME_DIST()`.

### interview
ROW_NUMBER gives unique numbers, RANK gives ties the same rank and leaves gaps, DENSE_RANK gives ties the same rank without gaps. For 'Nth highest value' I use DENSE_RANK; for 'exactly one row per group' I use ROW_NUMBER with a tie-breaker.

### task
Rank all employees by salary, highest first. Columns: `name`, `salary`, `rnk` (RANK), `dense_rnk` (DENSE_RANK). Order by `salary` descending, then `name`.

### hints
1. `RANK() OVER (ORDER BY salary DESC) AS rnk, DENSE_RANK() OVER (ORDER BY salary DESC) AS dense_rnk`.

## step second-highest
title: Second highest salary
kind: code
lang: sql
check: result
minutes: 5

### concept
The most famous SQL interview question. Three answers:

```sql
-- 1. MAX below MAX (simple, only works for the 2nd)
SELECT MAX(salary) AS second_highest
FROM employees
WHERE salary < (SELECT MAX(salary) FROM employees);

-- 2. DISTINCT + OFFSET (Nth: OFFSET N-1)
SELECT DISTINCT salary AS second_highest
FROM employees
ORDER BY salary DESC
LIMIT 1 OFFSET 1;

-- 3. DENSE_RANK (best: works for any N, per group, and with ties)
SELECT DISTINCT salary AS second_highest
FROM (SELECT salary, DENSE_RANK() OVER (ORDER BY salary DESC) AS r FROM employees) t
WHERE r = 2;
```

Details interviewers look for:
- **Ties**: if two people share the top salary, the "second highest" is the next *different* value. That is why we use DISTINCT or DENSE_RANK, not ROW_NUMBER.
- **No second value**: answer 1 returns NULL (MAX of nothing). Answer 2 returns no row. Wrap it to get NULL: `SELECT (SELECT ... LIMIT 1 OFFSET 1) AS second_highest`.
- **Per group**: add `PARTITION BY department`.

### interview
I use DENSE_RANK over salary descending and take rank N. It handles ties, works for any N and becomes per-department by adding PARTITION BY. For just the second highest, MAX where salary is below the MAX also works and returns NULL when there is none.

### task
Find the **second highest distinct salary in each department**. Departments that have only one distinct salary are not shown. Columns: `department`, `salary`.

### hints
1. `DENSE_RANK() OVER (PARTITION BY department ORDER BY salary DESC) AS r` in a subquery, then `WHERE r = 2` and `DISTINCT` (two people can share it).

## step top-n-per-group
title: Top N per group
kind: code
lang: sql
check: result
minutes: 5

### concept
"Top 3 products per category", "latest order per customer": rank inside each group, then keep rank <= N.

```sql
WITH ranked AS (
  SELECT c.name AS category, p.name AS product, p.price,
         ROW_NUMBER() OVER (PARTITION BY c.id ORDER BY p.price DESC, p.id) AS rn
  FROM products p
  JOIN categories c ON c.id = p.category_id
)
SELECT category, product, price
FROM ranked
WHERE rn <= 3;
```

Choose the function on purpose:
- `ROW_NUMBER`: exactly N rows per group (add a tie-breaker like `p.id`).
- `RANK` / `DENSE_RANK`: include all tied rows (may return more than N).

Other ways: `DISTINCT ON` (only for top 1), or `LATERAL` join:

```sql
SELECT c.name, top.name, top.price
FROM categories c
CROSS JOIN LATERAL (
  SELECT p.name, p.price FROM products p
  WHERE p.category_id = c.id
  ORDER BY p.price DESC LIMIT 3
) top;
```

LATERAL is fast when there is an index on `(category_id, price)` and many rows per group.

### interview
For top-N per group I compute ROW_NUMBER partitioned by the group and ordered by the metric, in a CTE, and filter rn <= N. I choose RANK instead if ties should all be included. For large tables a LATERAL subquery with LIMIT and a matching index can be faster.

### task
Find the **top 3 products by revenue in each category**. Revenue = `SUM(quantity * unit_price)` from `order_items`. Columns: `category`, `product`, `revenue`. If revenues tie, the smaller product id wins. (Products without a category are ignored.)

### hints
1. First a CTE with revenue per product (group by `c.id, c.name, p.id, p.name`), then `ROW_NUMBER() OVER (PARTITION BY category ORDER BY revenue DESC, product_id)`, then `WHERE rn <= 3`.

## step running-totals
title: Running totals and frames
kind: code
lang: sql
check: result ordered
minutes: 5

### concept
`SUM(...) OVER (ORDER BY ...)` gives a **running total** (cumulative sum):

```sql
SELECT id, created_at, total,
       SUM(total) OVER (ORDER BY created_at, id) AS running_total
FROM orders
WHERE customer_id = 1500;
```

### Frames
With `ORDER BY` in the window, the default frame is `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`: from the first row up to this row. **Careful:** `RANGE` treats rows with the same ORDER BY value as one "peer group", so ties get the same running total. Use `ROWS` to go row by row, or make the order unique.

```sql
-- moving average of the last 3 orders
SELECT id, total,
       ROUND(AVG(total) OVER (ORDER BY id ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 2) AS moving_avg_3
FROM orders
WHERE customer_id = 1500;
```

Frame words: `UNBOUNDED PRECEDING`, `N PRECEDING`, `CURRENT ROW`, `N FOLLOWING`, `UNBOUNDED FOLLOWING`.

Percent of total is another classic: `total / SUM(total) OVER () * 100`.

### interview
A running total is SUM over ORDER BY. The default frame is RANGE UNBOUNDED PRECEDING to CURRENT ROW, which groups ties together, so I use ROWS or a unique ordering for an exact row-by-row total. Moving averages use a ROWS BETWEEN N PRECEDING frame.

### task
For customer **1500**, list each order with a running total of `total` over time. Columns: `id`, `created_at`, `total`, `running_total`. Order by `created_at`, then `id`.

### hints
1. Put an ORDER BY inside OVER: `SUM(total) OVER (ORDER BY created_at, id)`.

## step lag-lead
title: LAG and LEAD
kind: code
lang: sql
check: result ordered
minutes: 4

### concept
`LAG(col)` reads the value from the **previous** row, `LEAD(col)` from the **next** row (inside the window order).

```sql
SELECT id, created_at,
       LAG(created_at)  OVER (ORDER BY created_at) AS prev_order,
       LEAD(created_at) OVER (ORDER BY created_at) AS next_order,
       created_at - LAG(created_at) OVER (ORDER BY created_at) AS gap
FROM orders
WHERE customer_id = 1500;
```

- The first row has no previous row, so LAG gives NULL. A default: `LAG(total, 1, 0)`.
- `LAG(col, 2)`: two rows back.
- Classic uses: day-over-day change, month-over-month growth, time between events, detecting changes ("status changed from X to Y").
- Also `FIRST_VALUE`, `LAST_VALUE` (watch the frame!) and `NTH_VALUE`.

### interview
LAG and LEAD read the previous or next row in the window order without a self join. I use them for period-over-period growth and for gaps between events. The first row gets NULL unless I give a default.

### task
For customer **1500**, show each order's `id`, `created_at`, and the previous order's time as `prev_created_at`. Order by `created_at`, then `id`.

### hints
1. `LAG(created_at) OVER (ORDER BY created_at, id) AS prev_created_at`.
