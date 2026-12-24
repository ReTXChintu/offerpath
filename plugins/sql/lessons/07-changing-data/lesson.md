---
id: changing-data
title: Changing data
order: 7
minutes: 9
interviewWeight: 2
topics: [sql, postgresql]
---

## step dml-returning
title: INSERT, UPDATE, DELETE with RETURNING
kind: code
lang: sql
check: script
minutes: 5

### concept
```sql
-- INSERT one or many rows
INSERT INTO customers (name, email, city, signup_date)
VALUES ('Test User', 'test.user@example.com', 'Pune', '2026-12-01'),
       ('Second User', 'second.user@example.com', NULL, '2026-12-02');

-- INSERT from a SELECT
INSERT INTO newsletter (email, subscribed_at)
SELECT email, current_date FROM customers WHERE id <= 3;

-- UPDATE: always check your WHERE first! Without WHERE every row changes.
UPDATE products SET price = price * 1.10 WHERE category_id = 2;

-- UPDATE with a join (Postgres: FROM; MySQL: UPDATE a JOIN b ...)
UPDATE orders o SET status = 'cancelled'
FROM customers c
WHERE c.id = o.customer_id AND c.city IS NULL AND o.status = 'pending';

-- DELETE
DELETE FROM newsletter WHERE subscribed_at < '2026-01-04';
```

### RETURNING (PostgreSQL)
`RETURNING` gives back the changed rows. No second query needed, for example to get the new id:

```sql
INSERT INTO customers (name, email, signup_date)
VALUES ('New One', 'new.one@example.com', current_date)
RETURNING id, name;
```

MySQL has **no RETURNING** (MariaDB has it for INSERT/DELETE). In MySQL you call `LAST_INSERT_ID()` after the insert.

Tips:
- `DELETE` without WHERE removes all rows, but slowly and row by row. `TRUNCATE` empties a table fast (and resets with `RESTART IDENTITY`).
- Run a `SELECT` with the same WHERE first to see what will change. Or wrap it in `BEGIN; ... ROLLBACK;` to try safely.
- Big updates lock many rows and bloat the table; do them in batches in production.

### interview
In Postgres I use RETURNING to get generated ids or the changed rows in the same statement, which avoids a second round trip and race conditions. MySQL lacks RETURNING, so there I use LAST_INSERT_ID(). For risky updates I run the WHERE as a SELECT first, or inside a transaction.

### task
Cancel all `pending` orders created **before 2025-03-01**: set their status to `'cancelled'`. Use `RETURNING id` so the result shows the ids of the changed orders.

### hints
1. `UPDATE orders SET status = 'cancelled' WHERE status = 'pending' AND created_at < '2025-03-01' RETURNING id;`

## step upsert
title: Upsert: INSERT ... ON CONFLICT
kind: code
lang: sql
check: script
minutes: 4

### concept
**Upsert** = insert the row, or update it if it already exists. It needs a **unique constraint or primary key** to detect "already exists".

```sql
INSERT INTO page_views (page, views)
VALUES ('/home', 1)
ON CONFLICT (page)                        -- the unique column(s)
DO UPDATE SET views = page_views.views + EXCLUDED.views;
```

- `EXCLUDED` is the row you *tried* to insert.
- `ON CONFLICT DO NOTHING`: skip duplicates silently (good for idempotent imports).
- `ON CONFLICT ON CONSTRAINT name`: name the constraint.
- It is **atomic**: safe when two requests run at the same time. "SELECT then INSERT" in app code is not: two requests can both see "no row" and both insert.
- MySQL: `INSERT ... ON DUPLICATE KEY UPDATE views = views + VALUES(views)` (8.0.20+: use a row alias instead of VALUES()).
- PostgreSQL 15+ also has the SQL-standard `MERGE`.

### interview
An upsert needs a unique constraint. In Postgres it is INSERT ... ON CONFLICT (key) DO UPDATE SET col = EXCLUDED.col, or DO NOTHING. It is atomic, unlike check-then-insert in application code, which has a race condition. MySQL's version is ON DUPLICATE KEY UPDATE.

### task
`page_views` has `/home` (10 views) and `/pricing` (3 views). With **one INSERT ... ON CONFLICT statement**, record one view for `/pricing` and one for `/blog`. A new page starts at 1; an existing page adds 1. Expected: `/home` 10, `/pricing` 4, `/blog` 1.

### hints
1. Add `ON CONFLICT (page) DO UPDATE SET views = page_views.views + EXCLUDED.views`.
