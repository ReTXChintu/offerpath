## Query basics

### What is the logical order of a SELECT query?
`FROM` / `JOIN` → `WHERE` → `GROUP BY` → `HAVING` → `SELECT` → `DISTINCT` → `ORDER BY` → `LIMIT/OFFSET`.

That is why a column alias from SELECT can't be used in WHERE (it doesn't exist yet), but can be used in ORDER BY. Window functions are computed at the SELECT step, so they can't be filtered in WHERE either: wrap the query in a CTE.

### What is the difference between WHERE and HAVING?
WHERE filters **rows** before grouping and can't use aggregates. HAVING filters **groups** after GROUP BY and can use aggregates like `COUNT(*) > 5`. Put every filter that doesn't need an aggregate in WHERE, so fewer rows are grouped.

### Explain the types of JOIN.
- **INNER**: only matching rows on both sides.
- **LEFT**: all rows from the left, NULLs where the right has no match. RIGHT is the mirror.
- **FULL OUTER**: all rows from both sides (MySQL doesn't have it; use LEFT JOIN UNION RIGHT JOIN).
- **CROSS**: every combination.
- **SELF**: a table joined to itself with two aliases (employee → manager).

Trap: a filter on the right table in WHERE turns a LEFT JOIN into an INNER JOIN; put it in ON.

### How does NULL behave in SQL?
NULL means unknown. Any comparison with NULL is unknown, so `= NULL` never matches: use `IS NULL`. WHERE keeps only TRUE rows (three-valued logic). Aggregates ignore NULLs; `COUNT(*)` counts rows, `COUNT(col)` counts non-NULL values. `NOT IN (subquery)` returns nothing if the subquery contains a NULL; use `NOT EXISTS`. `COALESCE` gives a default.

### UNION vs UNION ALL?
`UNION` removes duplicates (needs a sort or hash: slower). `UNION ALL` keeps everything and is faster. Use UNION ALL unless you really need de-duplication. Both need the same number of columns with compatible types.

### Subquery vs JOIN vs CTE: which is faster?
Usually the same: the planner rewrites IN/EXISTS subqueries into semi-joins and (since PostgreSQL 12) inlines simple CTEs. Choose the most readable form, then check with `EXPLAIN ANALYZE`. Correlated subqueries in the SELECT list can be slow on large tables without an index on the inner join column.

### What are window functions? How are they different from GROUP BY?
They compute values across rows related to the current row (`OVER (PARTITION BY ... ORDER BY ...)`) **without collapsing rows**. GROUP BY returns one row per group. Examples: `ROW_NUMBER`, `RANK`, `DENSE_RANK`, running `SUM`, `LAG/LEAD`, moving averages.

### ROW_NUMBER vs RANK vs DENSE_RANK?
For ties: ROW_NUMBER gives 1,2,3,4; RANK gives 1,2,2,4 (gaps); DENSE_RANK gives 1,2,2,3 (no gaps). Nth highest value → DENSE_RANK. Exactly one row per group → ROW_NUMBER with a tie-breaker.

### How do you find the second highest salary?
`SELECT MAX(salary) FROM employees WHERE salary < (SELECT MAX(salary) FROM employees);` or, for any N and per group, `DENSE_RANK() OVER (ORDER BY salary DESC)` and take rank N. Mention ties (use DISTINCT/DENSE_RANK) and the "no such value → NULL" case.

### How do you find and delete duplicate rows?
Find: `GROUP BY` the columns that should be unique `HAVING COUNT(*) > 1`. Delete keeping one: `ROW_NUMBER() OVER (PARTITION BY key ORDER BY id)` and delete where rn > 1, or `DELETE FROM t a USING t b WHERE a.key = b.key AND a.id > b.id`. Then add a unique constraint so it can't happen again.

## Design

### What are primary keys and foreign keys?
A **primary key** uniquely identifies a row (unique + not null, one per table, indexed). A **foreign key** says a column's value must exist in another table's key, keeping references valid. `ON DELETE CASCADE / RESTRICT / SET NULL` decides what happens to children when the parent is deleted. In PostgreSQL, FK columns are **not indexed automatically**: add indexes for joins and deletes.

### Explain normalization (1NF, 2NF, 3NF). When do you denormalize?
1NF: atomic values, no repeating groups. 2NF: no non-key column depends on only part of a composite key. 3NF: no non-key column depends on another non-key column. Goal: store each fact once, avoid update/insert/delete anomalies. Denormalize deliberately for read performance (stored totals, counters, reporting tables, materialized views) when you have measured a need, and keep the copies in sync.

### Surrogate key vs natural key? Integer vs UUID?
Natural keys (email, ISBN) can change and can be long; surrogate keys (generated ids) are stable and small, so most tables use a surrogate PK plus a UNIQUE constraint on the natural key. UUIDs are good for distributed generation and non-guessable ids, but random UUID v4 hurts index locality (especially MySQL's clustered PK); prefer time-ordered UUID v7 or bigint identity.

### View vs materialized view?
A view is a stored query, recomputed on every read, always fresh. A materialized view stores the result: fast reads but stale until `REFRESH MATERIALIZED VIEW` (use `CONCURRENTLY` with a unique index to avoid blocking readers). MySQL has no materialized views.

## Performance

### How does a B-tree index work and when is it used?
A balanced tree of sorted keys pointing to rows; lookups, ranges and ORDER BY take O(log n) instead of a full scan. The planner uses it when the filter is selective enough; for a large share of rows a sequential scan is cheaper. Composite indexes follow the leftmost-prefix rule: equality columns first, then the range/sort column.

### Why might a query not use an index?
Function or arithmetic on the column (`date(created_at)`, `lower(email)` without an expression index), low selectivity, leading wildcard `LIKE '%x'`, implicit type casts, wrong column order in a composite index, OR across columns, a tiny table, or stale statistics (run `ANALYZE`).

### How do you analyse a slow query?
`EXPLAIN (ANALYZE, BUFFERS)`: read it inside-out; look for Seq Scans on big tables, big differences between estimated and actual rows, nested loops over many rows, sorts spilling to disk. Then: add or fix indexes, rewrite non-sargable predicates, select fewer columns, paginate with keyset, update statistics. In production, `pg_stat_statements` finds the slowest queries overall.

### What do indexes cost?
Every INSERT/UPDATE/DELETE must update every index, so writes get slower; indexes use disk and RAM, and add VACUUM work. Updating an indexed column prevents HOT updates in Postgres. Index real query patterns and drop unused ones (`pg_stat_user_indexes.idx_scan = 0`).

### Covering, partial and expression indexes?
- Covering: contains every column the query needs (`INCLUDE (...)`), enabling an Index Only Scan.
- Partial: `WHERE status = 'pending'`: indexes only some rows; small and fast; also partial UNIQUE rules.
- Expression: on `lower(email)` or `(data ->> 'key')`; the query must use the same expression.

### OFFSET vs keyset pagination?
OFFSET reads and throws away all skipped rows: deep pages are slow, and rows shift when data changes. Keyset (`WHERE (created_at, id) > (last values) ORDER BY created_at, id LIMIT n`) is fast at any depth and stable, but can't jump to page N.

## Transactions and concurrency

### What is ACID?
Atomicity (all or nothing), Consistency (constraints always hold), Isolation (concurrent transactions don't interfere, to a chosen level), Durability (committed data survives a crash, thanks to the write-ahead log).

### Explain isolation levels and the anomalies they prevent.
Read Uncommitted (dirty reads allowed by the standard; Postgres treats it as Read Committed), Read Committed (no dirty reads; Postgres default), Repeatable Read (no non-repeatable reads; in Postgres also no phantoms; MySQL InnoDB default), Serializable (as if one at a time; may abort with a serialization error, so retry). Anomalies: dirty read, non-repeatable read, phantom read, lost update, write skew.

### What is MVCC?
Multi-Version Concurrency Control: writers create new row versions instead of overwriting, and each transaction reads from its snapshot. Readers don't block writers and writers don't block readers. Postgres keeps old versions in the table and cleans them with VACUUM (bloat if VACUUM can't keep up); MySQL InnoDB keeps them in the undo log.

### How do you prevent lost updates? What is SELECT ... FOR UPDATE?
Do arithmetic in SQL (`SET balance = balance - 100`), or lock rows with `SELECT ... FOR UPDATE` inside a transaction (others wait until commit), or optimistic locking with a version column (`WHERE id = 1 AND version = 7`, retry if 0 rows). `SKIP LOCKED` lets many workers take different jobs from a queue table.

### What is a deadlock and how do you avoid it?
Two transactions each hold a lock the other needs. The database detects it and aborts one (deadlock error). Avoid it by locking rows in a consistent order, keeping transactions short, and retrying the aborted transaction in the application.

## PostgreSQL vs MySQL

### What are the main differences between PostgreSQL and MySQL?
Postgres: richer SQL (FULL JOIN, RETURNING, DISTINCT ON, CTEs incl. data-modifying), JSONB with GIN, partial/expression indexes, materialized views, transactional DDL, extensions (PostGIS, pgvector), default Read Committed, MVCC with VACUUM. MySQL InnoDB: clustered primary key, undo-log MVCC, default Repeatable Read with gap locks, `AUTO_INCREMENT`, `ON DUPLICATE KEY UPDATE`, no RETURNING, case-insensitive default collation, very common for simple read-heavy web apps.

### JSON in PostgreSQL vs MySQL, and when would you use JSONB?
Postgres JSONB is binary, supports operators `->`, `->>`, `@>`, `?` and GIN indexes. MySQL's JSON is also binary; you index it via generated columns or multi-valued indexes. Use JSON for flexible, semi-structured attributes read together (settings, external payloads); keep fields you filter, join or constrain as real columns.

### When would you choose SQL over MongoDB (and the other way)?
SQL: related data with joins, strong consistency, multi-row transactions, ad-hoc reporting, enforced schema. MongoDB: document-shaped data read as a whole, very flexible or fast-changing schema, simple horizontal scaling of large write volumes. Postgres with JSONB covers many "I need some flexibility" cases without a second database.
