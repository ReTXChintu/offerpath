---
id: expressions
title: Expressions
order: 6
minutes: 9
interviewWeight: 2
topics: [sql, postgresql]
---

## step case-when
title: CASE and conditional aggregation
kind: code
lang: sql
check: result
minutes: 4

### concept
`CASE` is the SQL `if / else`. It returns a value, so you can use it anywhere a value fits.

```sql
SELECT id, total,
       CASE
         WHEN total >= 3000 THEN 'large'
         WHEN total >= 1000 THEN 'medium'
         ELSE 'small'                 -- without ELSE you get NULL
       END AS size
FROM orders
LIMIT 10;
```

The first matching `WHEN` wins, so order the conditions carefully.

### Conditional aggregation (pivot)
Put CASE inside an aggregate to turn rows into columns:

```sql
SELECT customer_id,
       SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END)      AS paid,
       COUNT(*) FILTER (WHERE status = 'cancelled')           AS cancelled   -- Postgres short form
FROM orders
WHERE customer_id <= 5
GROUP BY customer_id;
```

Also: `ORDER BY CASE status WHEN 'pending' THEN 1 WHEN 'paid' THEN 2 ELSE 3 END` for a custom sort order.

### interview
CASE is an expression, so I can use it in SELECT, WHERE, ORDER BY and inside aggregates. SUM of CASE, or COUNT with FILTER in Postgres, is how I pivot rows into columns, for example counts per status in one row.

### task
For each city (skip customers with no city), count the **paid** and the **cancelled** orders of its customers. Columns: `city`, `paid`, `cancelled`.

### hints
1. Group by `c.city` only, filter `WHERE c.city IS NOT NULL`, and use `COUNT(*) FILTER (WHERE o.status = 'paid') AS paid` (same for cancelled).

## step strings-dates
title: Strings and dates
kind: code
lang: sql
check: result ordered
minutes: 5

### concept
### Strings
```sql
SELECT name,
       upper(name), lower(name), length(name),
       split_part(email, '@', 2)       AS domain,
       name || ' <' || email || '>'     AS contact,   -- || joins text (MySQL: CONCAT)
       left(name, 3), replace(name, ' ', '_'),
       trim('  hi  ')
FROM customers
LIMIT 5;
```

### Dates and times
Types: `DATE`, `TIMESTAMP` (no time zone), `TIMESTAMPTZ` (with time zone, stored as UTC: the usual best choice for events), `INTERVAL`.

```sql
SELECT now(), current_date,
       current_date - INTERVAL '30 days'            AS days_ago_30,
       date_trunc('month', TIMESTAMP '2026-03-17 10:30') AS month_start,   -- 2026-03-01 00:00
       extract(year FROM TIMESTAMP '2026-03-17')      AS yr,
       to_char(TIMESTAMP '2026-03-17', 'YYYY-MM')     AS ym,
       DATE '2026-03-17' - DATE '2026-03-01'          AS days_between;  -- 16
```

### Grouping by month
```sql
SELECT date_trunc('month', created_at)::date AS month, COUNT(*) AS orders
FROM orders
GROUP BY 1
ORDER BY 1;
```

### Filter dates with a range (index-friendly)
```sql
-- good: the column is untouched, an index on created_at can be used
WHERE created_at >= '2026-03-01' AND created_at < '2026-04-01'
-- slower: a function on the column hides it from a normal index
WHERE date_trunc('month', created_at) = '2026-03-01'
```

### interview
I store events as timestamptz. For reports I group by date_trunc('month', ...). When filtering by date I use a half-open range, `>= start AND < next start`, because it is index-friendly and handles times inside the last day correctly; BETWEEN on timestamps misses the end of the last day.

### task
Monthly revenue for **2025**, counting only `paid` and `shipped` orders. Columns: `month` (a DATE, the first day of the month) and `revenue`. Order by `month`.

### hints
1. `date_trunc('month', created_at)::date AS month`, filter `created_at >= '2025-01-01' AND created_at < '2026-01-01'` and the statuses, then `GROUP BY 1 ORDER BY 1`.
