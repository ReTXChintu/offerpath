---
id: interview-round
title: Interview round
order: 13
minutes: 31
interviewWeight: 2
topics: [sql, postgresql]
project: true
---

## step round-duplicates
title: Round 1: Find duplicate emails
kind: code
lang: sql
check: result
minutes: 4

### concept
Classic warm-up. `newsletter` has the same email several times, sometimes in different letter case (`Asha@Example.com` vs `asha@example.com`).

Pattern: **GROUP BY the thing that should be unique, HAVING COUNT(*) > 1**.

Talk about the follow-ups: "how do you prevent it?" (a UNIQUE index on `lower(email)`, or the `citext` type), "how do you delete them?" (next problem).

### interview
I group by the normalized value, lower(email), and keep groups with HAVING COUNT(*) > 1. To prevent duplicates I'd add a unique index on lower(email).

### task
List emails that appear **more than once**, ignoring letter case. Columns: `email` (lower case) and `times`.

### hints
1. Group by `lower(email)` and select `lower(email) AS email`.

## step round-delete-duplicates
title: Round 2: Delete duplicates, keep the first
kind: code
lang: sql
check: script
minutes: 4

### concept
Remove duplicate rows but **keep one** (the lowest id) of each.

Way 1, window function:
```sql
DELETE FROM newsletter
WHERE id IN (
  SELECT id FROM (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY lower(email) ORDER BY id) AS rn
    FROM newsletter
  ) t
  WHERE rn > 1
);
```

Way 2, self join (Postgres `USING`):
```sql
DELETE FROM newsletter a
USING newsletter b
WHERE lower(a.email) = lower(b.email) AND a.id > b.id;
```

Try it with `BEGIN; ... ; SELECT * FROM newsletter; ROLLBACK;` first. In real life, run it in a transaction, then add a unique index so it can't happen again.

### interview
I number the rows within each duplicate group with ROW_NUMBER ordered by id and delete everything with rn > 1, or use a self-join delete where a.id > b.id. Then I add a unique index to prevent new duplicates. With no id column, Postgres' ctid can identify physical rows.

### task
Delete duplicate rows from `newsletter` (same email ignoring case), **keeping the row with the lowest id** in each group. 6 rows should remain.

### hints
1. `DELETE FROM newsletter WHERE id IN (SELECT id FROM (... the starter query ...) t WHERE rn > 1);`

## step round-nth-highest
title: Round 3: Nth highest salary
kind: code
lang: sql
check: result
minutes: 4

### concept
"Write a query for the Nth highest salary." Watch the traps:
- **Ties**: two people with 150,000 count as one salary value. Use `DISTINCT` or `DENSE_RANK`.
- **Not enough values**: return NULL, not "no row". Wrapping the query as a scalar subquery does that: `SELECT (subquery) AS x`.
- `OFFSET` is N-1.

```sql
SELECT salary FROM employees ORDER BY salary DESC;   -- look at the ties first
```

### interview
I take distinct salaries ordered descending with OFFSET N-1 LIMIT 1, wrapped in a scalar subquery so it returns NULL when there are fewer than N values. With DENSE_RANK I can do the same per department.

### task
Return the **7th highest distinct salary** as `nth_salary` (NULL if there is none).

### hints
1. Duplicates push the answer down. Add `DISTINCT`: `SELECT (SELECT DISTINCT salary FROM employees ORDER BY salary DESC LIMIT 1 OFFSET 6) AS nth_salary;`

## step round-mom-growth
title: Round 4: Month-over-month growth
kind: code
lang: sql
check: result ordered
minutes: 3

### concept
"Show monthly revenue and growth versus the previous month." Steps:
1. Revenue per month (CTE with `date_trunc`).
2. Previous month's revenue with `LAG`.
3. Growth % = (this - previous) / previous * 100. Use `NULLIF(previous, 0)` to avoid division by zero.

### interview
I aggregate revenue per month in a CTE, then use LAG to get the previous month on the same row, and compute the percentage change with NULLIF to avoid dividing by zero. The first month has no previous value, so growth is NULL.

### task
For **2025**, `paid` + `shipped` orders: columns `month` (date), `revenue`, `prev_revenue`, `growth_pct` (rounded to 1 decimal). Order by `month`.

### hints
1. Wrap the starter in a CTE `m`, then `LAG(revenue) OVER (ORDER BY month) AS prev_revenue` and `ROUND((revenue - prev) / NULLIF(prev, 0) * 100, 1)`.

## step round-streaks
title: Round 5: Longest login streak (gaps and islands)
kind: code
lang: sql
check: result
minutes: 4

### concept
"Find each user's longest run of consecutive login days." This is the **gaps and islands** problem.

The trick: in a run of consecutive dates, `login_date - ROW_NUMBER()` is the **same date** for every row of the run.

| login_date | rn | login_date - rn |
|---|---|---|
| Mar 1 | 1 | Feb 28 |
| Mar 2 | 2 | Feb 28 |
| Mar 3 | 3 | Feb 28 |
| Mar 5 | 4 | Mar 1 |
| Mar 6 | 5 | Mar 1 |

Group by `(user_id, login_date - rn)`: each group is one streak; `COUNT(*)` is its length.

```sql
SELECT user_id, login_date,
       login_date - ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY login_date)::int AS grp
FROM logins
ORDER BY user_id, login_date;
```

(`date - integer` gives a date in Postgres.)

### interview
It's gaps and islands: subtract a ROW_NUMBER from the date; consecutive dates get the same group key. Then I group by user and key to get each streak length, and take the MAX per user.

### task
For each user in `logins`, return `user_id` and `longest_streak` (the most consecutive days).

### hints
1. CTE 1: `login_date - ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY login_date)::int AS grp`. CTE 2: `COUNT(*)` per `user_id, grp`. Final: `MAX(...)` per user.

## step round-above-avg
title: Round 6: Above the department average
kind: code
lang: sql
check: result
minutes: 4

### concept
"Employees who earn more than the average of their department." Two classic answers:

```sql
-- correlated subquery
SELECT e.name FROM employees e
WHERE e.salary > (SELECT AVG(salary) FROM employees x WHERE x.department = e.department);
```

```sql
-- window function (one pass over the table)
SELECT name FROM (
  SELECT name, salary, AVG(salary) OVER (PARTITION BY department) AS dept_avg
  FROM employees
) t
WHERE salary > dept_avg;
```

### interview
Either a correlated subquery comparing to the department average, or a window AVG partitioned by department in a subquery, then filter. The window version scans the table once and is usually what I'd write.

### task
List employees who earn **more than their department's average salary**. Columns: `name`, `department`, `salary`.

### hints
1. The starter compares to the company average. Compare to the **department** average: `AVG(salary) OVER (PARTITION BY department)` in a subquery.

## step round-top-customer-city
title: Round 7: Best customer in each city
kind: code
lang: sql
check: result
minutes: 4

### concept
"Top 1 per group" with a join and an aggregate first. Plan:
1. Spend per customer (paid + shipped) joined to their city.
2. `ROW_NUMBER() OVER (PARTITION BY city ORDER BY spend DESC, customer_id)`.
3. Keep `rn = 1`.

Postgres alternative for top 1: `SELECT DISTINCT ON (city) ... ORDER BY city, spend DESC, customer_id`.

### interview
I aggregate spend per customer, rank customers within each city with ROW_NUMBER ordered by spend with a tie-breaker, and keep rank 1. In Postgres DISTINCT ON does top-1-per-group in one step.

### task
For each city (skip customers without a city), find the customer with the **highest spend** on `paid` + `shipped` orders. Ties: lowest `customer_id` wins. Columns: `city`, `customer_id`, `spend`.

### hints
1. CTE `spend`: `GROUP BY c.city, c.id` with `SUM(o.total)`. Then `ROW_NUMBER() OVER (PARTITION BY city ORDER BY spend DESC, customer_id) AS rn` and `WHERE rn = 1`.

## step round-bought-together
title: Round 8: Products bought together
kind: code
lang: sql
check: result ordered
minutes: 4

### concept
"Which pairs of products are most often bought in the same order?" (market basket analysis).

Self join `order_items` on the **same order**, with `a.product_id < b.product_id`:
- `<` (not `<>`) counts each pair **once**: (3, 40) but not also (40, 3),
- and it removes pairs of a product with itself.

```sql
SELECT a.order_id, a.product_id AS a, b.product_id AS b
FROM order_items a
JOIN order_items b ON b.order_id = a.order_id AND a.product_id < b.product_id
WHERE a.order_id <= 3;
```

### interview
I self-join order_items on order_id with a.product_id < b.product_id so each unordered pair appears once and never pairs a product with itself, then group by the pair and count. On big data I'd precompute this in a summary table.

### task
Find the **5 product pairs** that appear together in the most orders. Columns: `product_a`, `product_b` (ids, `product_a < product_b`), `times`. Order by `times` descending, then `product_a`, then `product_b`.

### hints
1. The starter pairs each product with itself. Add `AND a.product_id < b.product_id` to the join condition.
