---
id: modern-sql
title: Joins, CTEs and window functions in MySQL 8
order: 9
minutes: 15
interviewWeight: 2
topics: [mysql, joins, full outer join, cte, recursive cte, window functions, group by]
---

## step full-join
title: There is no FULL JOIN
kind: code
lang: mysql
check: script
minutes: 7

### concept
MySQL has `INNER`, `LEFT`, `RIGHT` and `CROSS JOIN`, but no `FULL OUTER JOIN`. You build it from two halves:

1. everything from the left table, with its match if there is one;
2. **plus** the rows of the right table that have **no** match on the left.

```sql
SELECT p.sku, p.qty, s.qty FROM plan p LEFT JOIN stock s ON s.sku = p.sku
UNION ALL
SELECT s.sku, p.qty, s.qty FROM stock s LEFT JOIN plan p ON p.sku = s.sku
WHERE p.sku IS NULL;                -- only what the first half can't show
```

With the condition in the second half nothing comes twice, so `UNION ALL` is right and cheaper than `UNION`.

A trap: `FROM plan FULL JOIN stock …` doesn't fail at `FULL`. MySQL reads the word as an **alias** for `plan`, does an inner join, and complains about something else, or about nothing.

Also new since 8.0.31: `INTERSECT` and `EXCEPT`. PostgreSQL has had them forever.

### interview
MySQL has no FULL OUTER JOIN. I combine a LEFT JOIN with the rows of the other table that found no match, using UNION ALL. The condition on the second half matters: without it, matching rows come back twice.

### task
Every night our payments are compared with the bank's. Both tables have the columns `reference` (primary key) and `amount`: `our_payments` and `bank_payments`.

List every payment that is **only on one side**, or on both with a **different amount**. Columns: `reference`, `our_amount`, `bank_amount` (`NULL` for the side that is missing), sorted by `reference`.

### hints
1. Start with our payments joined to the bank's, and keep the ones with no partner or another amount.
2. That can't show payments only the bank knows. Add them with a second query that starts from the bank's table.
3. One ORDER BY at the very end sorts the combined result.

## step calendar
title: Days without orders, and a running total
kind: code
lang: mysql
check: script
minutes: 8

### concept
Since MySQL 8.0 there are **common table expressions** (`WITH`), also recursive ones, and **window functions**, with the syntax you know: `ROW_NUMBER() OVER (PARTITION BY … ORDER BY …)`, `SUM(…) OVER (…)`, `LAG`, `LEAD`. Differences to PostgreSQL:

- no `generate_series`: build a list of days or numbers with a **recursive CTE**. It stops with an error after 1,000 rounds (`cte_max_recursion_depth`);
- no `FILTER (WHERE …)`: use `SUM(status = 'paid')`, since a comparison is 1 or 0, or `CASE`;
- no `DISTINCT ON`: use `ROW_NUMBER()` in a CTE and keep number 1;
- the text aggregate is `GROUP_CONCAT`, and it **cuts** the result at 1,024 bytes (`group_concat_max_len`).

```sql
WITH RECURSIVE numbers (n) AS (
  SELECT 1
  UNION ALL
  SELECT n + 1 FROM numbers WHERE n < 5
)
SELECT n FROM numbers;                       -- 1 2 3 4 5
```

A window function may use an aggregate of the same query: `SUM(COUNT(*)) OVER (ORDER BY day)` is a running total of the daily counts.

MySQL 5.7 has none of this. If a company still runs it, you write self-joins or do it in the app.

### interview
MySQL has CTEs, recursive CTEs and window functions since version 8.0. There is no generate_series, so for a report with empty days I build the calendar with a recursive CTE and LEFT JOIN the data to it. A running total is a window SUM ordered by the day. On 5.7 none of this exists, so I ask which version they run.

### task
A chart shows refunds per day for **2026-03-01 to 2026-03-14**, and days with no refund must be there with a 0.

Return one row per day, in order, with `day`, `refunds` (the number of orders created that day with status `refunded`) and `running_total` (the refunds since March 1). The starter misses the empty days and the total.

### hints
1. First make the fourteen days with a recursive CTE. The first part gives March 1, the second adds one day while the end is not reached.
2. Join the orders to the days, keeping days with no match. The status belongs to the join condition: in the where clause it would remove the empty days again.
3. Count a column of the orders table and not the rows, so that a day without a match gives 0. The running total is a window sum over that count.
