---
id: compare
title: Compare
order: 12
minutes: 14
interviewWeight: 2
topics: [sql, postgresql]
---

## step postgres-vs-mysql
title: PostgreSQL vs MySQL
kind: code
lang: sql
check: result ordered
minutes: 8

### concept
Both are excellent open-source relational databases. The SQL is ~90% the same. The differences interviewers ask about:

| Topic | PostgreSQL | MySQL (InnoDB) |
|---|---|---|
| Auto id | `GENERATED ALWAYS AS IDENTITY` (or old `SERIAL`) | `AUTO_INCREMENT` |
| LIMIT | `LIMIT 10 OFFSET 20` | same, plus `LIMIT 20, 10` (offset first!) |
| Upsert | `ON CONFLICT (key) DO UPDATE SET x = EXCLUDED.x` | `ON DUPLICATE KEY UPDATE x = VALUES(x)` |
| Get changed rows | `RETURNING *` | no RETURNING; `LAST_INSERT_ID()` |
| JSON | `JSONB` (binary, GIN indexes, rich operators) | `JSON` (binary too), index via generated columns / multi-valued indexes |
| String join | `'a' \|\| 'b'` | `CONCAT('a', 'b')` (`\|\|` means OR by default!) |
| NULL default | `COALESCE` | `COALESCE` or `IFNULL` |
| Case of text compare | case-sensitive (`ILIKE`, `citext` for insensitive) | default collation is case-**insensitive** |
| Identifiers | unquoted names folded to lower case; `"Name"` keeps case | table name case depends on the OS / `lower_case_table_names` |
| Storage | heap table + separate indexes | **clustered** primary key: the table *is* the PK B-tree; secondary indexes store the PK |
| MVCC | new row version in the table, cleaned by **VACUUM** | old versions in the **undo log**, purged automatically |
| Default isolation | Read Committed | Repeatable Read (with gap locks) |
| DDL in transactions | yes, `CREATE TABLE` can be rolled back | no, DDL causes an implicit commit |
| Extras | FULL JOIN, partial & expression indexes, materialized views, arrays, rich types, extensions (PostGIS, pgvector), `DISTINCT ON` | no FULL JOIN, no partial indexes, no materialized views |
| Booleans | real `BOOLEAN` | `TINYINT(1)` |
| Replication / ops | streaming + logical replication | very mature, simple replication; huge hosting ecosystem |

### Side by side
```sql
-- MySQL
CREATE TABLE users (id INT AUTO_INCREMENT PRIMARY KEY, email VARCHAR(255) UNIQUE);
INSERT INTO users (email) VALUES ('a@x.com')
  ON DUPLICATE KEY UPDATE email = VALUES(email);
SELECT LAST_INSERT_ID();
SELECT * FROM users LIMIT 20, 10;
```
```sql
-- PostgreSQL
CREATE TABLE users (id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, email TEXT UNIQUE);
INSERT INTO users (email) VALUES ('a@x.com')
  ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
  RETURNING id;
SELECT * FROM users LIMIT 10 OFFSET 20;
```

### Clustered primary key (MySQL) in one picture
In InnoDB, rows are stored **in primary key order**. A random UUID v4 primary key inserts all over the tree: page splits, slow inserts, big indexes. Prefer an auto-increment or time-ordered id (UUID v7). In Postgres the table is a heap, so this hurts less (but the PK index still grows randomly).

### When to pick which
- **PostgreSQL**: complex queries and reporting, strict correctness, JSONB + relational in one DB, geo (PostGIS), vectors (pgvector), extensions. The usual default for new projects.
- **MySQL**: simple high-volume read-heavy web apps, teams and tools already on MySQL (WordPress, many PHP stacks), managed options everywhere, very predictable replication.

### interview
Both are solid relational databases. Postgres is richer: JSONB with GIN, partial and expression indexes, RETURNING, transactional DDL, materialized views, extensions like PostGIS and pgvector. MySQL InnoDB uses a clustered primary key and undo-log MVCC, defaults to Repeatable Read, and is very popular for simple read-heavy web apps. For a new product with complex data I'd pick Postgres; I'd stay with MySQL where the team and ecosystem already are.

### task
Translate this **MySQL** query to PostgreSQL. It shows customers 11 to 15 (by id) with a default text for a missing phone:

```sql
-- MySQL
SELECT name, IFNULL(phone, 'n/a') AS phone
FROM customers
ORDER BY id
LIMIT 10, 5;
```

### hints
1. `IFNULL` → `COALESCE`, and `LIMIT 10, 5` (offset, count) → `LIMIT 5 OFFSET 10`.

## step sql-vs-mongo
title: SQL for MongoDB developers
kind: code
lang: sql
check: result ordered
minutes: 6

### concept
You know MongoDB. Here is the mapping:

| MongoDB | SQL |
|---|---|
| database / collection / document / field | database / table / row / column |
| `_id` | primary key |
| `db.orders.find({status: "paid"}, {total: 1})` | `SELECT total FROM orders WHERE status = 'paid'` |
| `.sort({created_at: -1}).skip(20).limit(10)` | `ORDER BY created_at DESC OFFSET 20 LIMIT 10` |
| `$match` | `WHERE` (before grouping) or `HAVING` (after) |
| `$group: {_id: "$customer_id", n: {$sum: 1}}` | `GROUP BY customer_id` with `COUNT(*)` |
| `$sum: "$total"`, `$avg`, `$max` | `SUM(total)`, `AVG`, `MAX` |
| `$project` | the `SELECT` list |
| `$lookup` | `JOIN` (`LEFT JOIN`, since $lookup keeps docs with no match) |
| `$unwind` | a join to the child table (or `unnest` / `jsonb_array_elements`) |
| `$addFields` with `$cond` | `CASE WHEN` |
| `$setWindowFields` | window functions `OVER (...)` |
| `$facet` | several CTEs, or `GROUPING SETS` |
| embedded array of items | a child table (`order_items`) with a foreign key |
| `updateOne(..., {upsert: true})` | `INSERT ... ON CONFLICT DO UPDATE` |
| multi-document transaction | `BEGIN ... COMMIT` (normal, cheap, everywhere) |
| schema validation (optional) | schema + constraints (always) |
| `createIndex({a: 1, b: -1})` | `CREATE INDEX ON t (a, b DESC)` |

### Thinking differently
- Mongo: **design for the query**, embed data read together. SQL: **normalize**, then join at read time. Joins are cheap with the right indexes.
- In SQL the schema is enforced: types, NOT NULL, FKs. Migrations change it.
- Many-to-many is a **join table** (`enrollments`), not arrays of ids on both sides.
- Need flexibility in Postgres? A `JSONB` column gives you documents inside SQL.

### interview
Coming from MongoDB: $match is WHERE, $group is GROUP BY, $lookup is a LEFT JOIN, $unwind is joining a child table, and $setWindowFields maps to window functions. In SQL I normalize and join instead of embedding, the schema and constraints are enforced by the database, and multi-row transactions are the normal case. When part of the data is truly schemaless, I use a JSONB column.

### task
Translate this MongoDB pipeline to SQL:

```js
db.orders.aggregate([
  { $match: { status: "paid" } },
  { $group: { _id: "$customer_id", orders: { $sum: 1 }, revenue: { $sum: "$total" } } },
  { $sort: { orders: -1, _id: 1 } },
  { $limit: 5 }
])
```

Columns: `customer_id`, `orders`, `revenue`.

### hints
1. `WHERE status = 'paid'`, `SUM(total) AS revenue`, `ORDER BY orders DESC, customer_id`, `LIMIT 5`.
