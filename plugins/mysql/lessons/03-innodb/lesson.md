---
id: innodb
title: "InnoDB: the table is its primary key"
order: 3
minutes: 17
interviewWeight: 3
topics: [mysql, innodb, clustered index, primary key, uuid, myisam, storage engine]
---

## step uuid-key
title: Why a random UUID hurts as a primary key
kind: code
lang: mysql
check: script
minutes: 7

### concept
In PostgreSQL a table is a heap: rows lie anywhere, and the primary key is one more index that points to them. In **InnoDB the table is the primary key's B-tree**. The rows themselves sit in its leaf pages, in primary key order. That is the **clustered index**.

Two things follow:

1. **Rows arrive in key order.** With `AUTO_INCREMENT`, each new row goes to the end of the last page. With a **random UUID**, each row belongs somewhere in the middle: pages split, end up about half to two thirds full, and the whole index must stay in memory for inserts to be fast.
2. **Every secondary index stores the primary key** as its pointer to the row. A `CHAR(36)` key is copied into every index entry; a `BIGINT` needs 8 bytes.

The usual design has both: a small, growing key inside, and a public id for URLs and APIs:

```sql
CREATE TABLE tickets (
  id        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id BINARY(16) NOT NULL,
  UNIQUE KEY uq_public_id (public_id)
);
INSERT INTO tickets (public_id) VALUES (UUID_TO_BIN(UUID()));
SELECT BIN_TO_UUID(public_id) FROM tickets;
```

`BINARY(16)` holds the 16 real bytes of the UUID instead of 36 letters. If the UUID must be the primary key, use one that grows with time: version 7, made in the app, or `UUID_TO_BIN(UUID(), 1)`, which puts the time part of MySQL's version 1 first.

A table without a primary key gets a hidden 6-byte one that you can't use. Always define one.

### interview
InnoDB stores the table inside the primary key's B-tree, so inserts with a random UUID land all over it: pages split, the table grows and the cache works badly. The key is also copied into every secondary index. I use a BIGINT AUTO_INCREMENT internally and expose a UUID in a unique BINARY(16) column, or a time-ordered UUID if it has to be the key.

### task
Create `invoices` so that new rows always go to the end of the table, and clients still get an id nobody can guess:

- `id`: a small, growing primary key;
- `public_id`: a UUID in **16 bytes**, required, no duplicates;
- `customer_id` and `total`, as in the starter.

Then add one invoice for customer 42 with a total of 990.00 and a new UUID, and end with a `SELECT` that returns its public id **as text**, in a column called `public_id`.

### hints
1. The clustered key and the id the client sees can be two different columns.
2. A UUID as text has 36 characters, but only 16 bytes of information. There is a type for a fixed number of bytes.
3. MySQL has a pair of functions that turn a UUID's text into bytes and back.

## step secondary-index
title: What is inside a secondary index?
kind: predict
lang: mysql
minutes: 4
answer: 0

### concept
A lookup through a secondary index takes two steps in InnoDB:

1. walk the secondary index to the entry, which holds the indexed columns **and the primary key**;
2. walk the clustered index with that primary key to the row, for any other column.

Step 2 happens for **every** matching entry. For 10 rows it costs nothing; for 100,000 rows it is 100,000 jumps, and the optimizer may prefer to read the whole table.

When the secondary index already holds every column the query needs, step 2 is skipped. `EXPLAIN` shows **Using index** then: a covering index. PostgreSQL calls it an Index Only Scan, but MySQL needs no visibility map and no vacuum for it.

### interview
In InnoDB a secondary index entry contains the indexed columns plus the primary key, not a physical row address. So a lookup is two B-tree walks: the secondary index, then the clustered index. If the query only needs the indexed columns and the primary key, the second walk disappears, and EXPLAIN shows Using index.

### task
`orders (id, customer_id, status, total, created_at)` has the primary key `id` and **one** more index, on `(customer_id)`. Which query is answered from that index alone, without reading the table?

### choices
1. `SELECT id FROM orders WHERE customer_id = 42`
2. `SELECT status FROM orders WHERE customer_id = 42`
3. `SELECT id FROM orders WHERE customer_id = 42 AND status = 'paid'`
4. `SELECT * FROM orders WHERE customer_id = 42 LIMIT 1`

### why
The index entry holds `customer_id` and, because every InnoDB index carries it, the primary key `id`. The other three need `status` or the full row, so each match costs a second walk through the clustered index.

## step engines
title: "InnoDB or MyISAM: the rollback that does nothing"
kind: code
lang: mysql
check: script
minutes: 6

### concept
MySQL has exchangeable **storage engines**, chosen per table. In practice:

| | InnoDB (the default since 5.5) | MyISAM (old) |
|---|---|---|
| transactions, rollback | yes | **no** |
| locks | rows | the whole table |
| after a crash | recovers by itself | may need `REPAIR TABLE` |
| foreign keys | yes | accepted, then ignored |

You will meet MyISAM only in old schemas. The dangerous part is the **silence**: `START TRANSACTION`, `INSERT`, `ROLLBACK` run without an error on a MyISAM table, but the row stays. (There is a warning, 1196, on the rollback.)

```sql
SELECT TABLE_NAME, ENGINE FROM information_schema.tables WHERE TABLE_SCHEMA = DATABASE();
ALTER TABLE old_table ENGINE = InnoDB;    -- rebuilds the table; writes wait while it runs
```

`MEMORY` tables exist too: fast, gone after a restart.

### interview
InnoDB is the default engine: transactions, row locks, crash recovery and foreign keys. MyISAM has none of these; it locks the whole table, and a ROLLBACK on it silently does nothing. If I find MyISAM tables in an old schema I convert them with ALTER TABLE ENGINE = InnoDB, in a quiet hour, because it rebuilds the table and blocks writes.

### task
`audit_log` comes from an old schema. Run the starter first: the row is still there after the `ROLLBACK`.

Make rollbacks work for `audit_log`, without losing its 500 rows. Keep the rest of the script below your change, so it proves the fix: the last `SELECT` must return 500.

### hints
1. Ask which storage engine the table uses. The other engine has transactions.
2. The engine is a property of the table, and it can be changed with an alter that keeps the rows.
