---
id: transactions
title: Transactions
order: 10
minutes: 19
interviewWeight: 3
topics: [sql, postgresql]
---

## step transactions
title: Transactions and ACID
kind: code
lang: sql
check: script
minutes: 6

### concept
A **transaction** groups statements into **one unit**: all of them happen, or none.

```sql
BEGIN;                                                   -- or START TRANSACTION
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;
COMMIT;                                                  -- make it permanent
-- ROLLBACK;  would undo everything since BEGIN
```

Without a transaction, a crash between the two updates would make 100 disappear.

### ACID
- **Atomicity**: all or nothing.
- **Consistency**: constraints hold before and after (e.g. `CHECK (balance >= 0)`).
- **Isolation**: concurrent transactions don't see each other's half-done work (how much: the next lesson).
- **Durability**: after COMMIT the data survives a crash (written to the WAL, the write-ahead log, first).

### An error aborts the transaction
In PostgreSQL, after any error inside a transaction, every next statement fails with *"current transaction is aborted"* until you ROLLBACK. Try it: Ravi has only 500, so this transfer breaks the CHECK constraint and nothing changes:

```sql
BEGIN;
UPDATE accounts SET balance = balance + 600 WHERE id = 1;
UPDATE accounts SET balance = balance - 600 WHERE id = 2;   -- violates CHECK (balance >= 0)
COMMIT;
```

This playground stops at the first error and rolls back a transaction that is still open. Now run `SELECT * FROM accounts;`: Asha still has 1000, so the first UPDATE was undone too.

**Savepoints** undo only part of a transaction: `SAVEPOINT s1; ... ROLLBACK TO SAVEPOINT s1;`

Each single statement outside BEGIN is its own transaction (*autocommit*).

### interview
A transaction makes several statements atomic: all commit or all roll back. ACID means atomicity, consistency through constraints, isolation between concurrent transactions, and durability through the write-ahead log. In Postgres an error aborts the whole transaction until ROLLBACK; savepoints allow partial rollback. In app code I keep transactions short and do no network calls inside them.

### task
Transfer **300** from Asha (account 1) to Ravi (account 2) **inside a transaction**, and commit it. Expected balances: Asha 700, Ravi 800, Meera 0.

### hints
1. `BEGIN;` then two UPDATEs (one minus, one plus), then `COMMIT;`

## step isolation
title: Isolation levels and anomalies
kind: code
lang: sql
check: result
minutes: 7

### concept
When transactions run **at the same time**, strange things can happen. The SQL standard names these **anomalies**:

| Anomaly | What happens |
|---|---|
| **Dirty read** | you read another transaction's change that is **not committed yet** (and may be rolled back). |
| **Non-repeatable read** | you read a row twice in one transaction and get **different values**, because someone committed an UPDATE in between. |
| **Phantom read** | you run the same `WHERE` twice and get **new or missing rows**, because someone committed an INSERT/DELETE in between. |
| **Lost update** | two transactions read the same value, both write, one write is lost. |
| **Write skew** | two transactions each check a rule, then both write, and together they break it (e.g. both doctors go off call). |

### The four levels (and what PostgreSQL really does)
| Level | Dirty read | Non-repeatable | Phantom | Notes |
|---|---|---|---|---|
| Read Uncommitted | (allowed by standard) | possible | possible | **Postgres treats it as Read Committed**: never dirty reads |
| **Read Committed** | no | possible | possible | **PostgreSQL default.** Each *statement* sees data committed before it started |
| Repeatable Read | no | no | no in PG | One snapshot for the **whole transaction**. Concurrent update of the same row: error, retry |
| Serializable | no | no | no | Like running one by one. May fail with a serialization error: **the app must retry** |

**MySQL InnoDB default is Repeatable Read** (Postgres: Read Committed). InnoDB prevents most phantoms with *gap locks*.

Postgres uses **MVCC** (multi-version concurrency control): an UPDATE writes a new row version; readers keep seeing the old version from their snapshot. So **readers don't block writers and writers don't block readers**. Old versions are cleaned up by **VACUUM**.

### Set the level
```sql
BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT current_setting('transaction_isolation');
COMMIT;
```

Note: PGlite (this playground) is a single connection, so we can't run two sessions at once to *see* an anomaly. In a real database open two `psql` windows and try: session A `BEGIN; SELECT balance FROM accounts WHERE id=1;`, session B updates and commits, session A selects again (it changes under Read Committed, not under Repeatable Read).

### interview
Isolation levels trade consistency for concurrency. Read Committed prevents dirty reads; Repeatable Read gives a stable snapshot for the whole transaction; Serializable behaves as if transactions ran one at a time but can abort, so the application retries. Postgres defaults to Read Committed and uses MVCC, so readers and writers don't block each other; MySQL InnoDB defaults to Repeatable Read.

### task
Start a transaction at **REPEATABLE READ**, and inside it return one row with columns `level` (the current isolation level from `current_setting('transaction_isolation')`) and `total` (the sum of all account balances). Then commit.

### hints
1. `BEGIN ISOLATION LEVEL REPEATABLE READ;` (or `BEGIN; SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;`).

## step locking
title: Locking: SELECT ... FOR UPDATE and deadlocks
kind: code
lang: sql
check: script
minutes: 6

### concept
### The lost update problem
Two app requests withdraw money at the same time, both in Read Committed:
1. A reads balance = 1000. 2. B reads balance = 1000.
3. A writes 1000 - 200 = 800. 4. B writes 1000 - 300 = 700. **A's withdrawal is lost.**

### Fix 1: do the math in SQL (atomic update)
`UPDATE accounts SET balance = balance - 200 WHERE id = 1;` The row lock makes B wait and re-read the new value.

### Fix 2: pessimistic locking with SELECT ... FOR UPDATE
Lock the rows you read, so others **wait** until you commit:

```sql
BEGIN;
SELECT balance FROM accounts WHERE id = 1 FOR UPDATE;   -- others trying to lock/update id 1 now wait
-- app checks the balance, then:
UPDATE accounts SET balance = balance - 200 WHERE id = 1;
COMMIT;                                                  -- lock released
```

- `FOR UPDATE NOWAIT`: error at once instead of waiting.
- `FOR UPDATE SKIP LOCKED`: skip rows others locked. Perfect for **job queues**: many workers each take a different job.
- `FOR SHARE`: others can read-lock too, but not update.

### Fix 3: optimistic locking
Add a `version` column. `UPDATE ... SET balance = ..., version = version + 1 WHERE id = 1 AND version = 7;` If 0 rows changed, someone else won: reload and retry. Good when conflicts are rare (ORMs like TypeORM/Prisma support it).

### Deadlocks
A locks row 1 and wants row 2; B locks row 2 and wants row 1. Both wait forever. PostgreSQL detects it (after `deadlock_timeout`, 1 s), **aborts one transaction** with a deadlock error, and the app should retry.
Prevent it: **always lock rows in the same order** (e.g. `ORDER BY id FOR UPDATE`), keep transactions short.

### interview
To avoid lost updates I either do the arithmetic inside the UPDATE, lock the rows with SELECT ... FOR UPDATE, or use optimistic locking with a version column. SKIP LOCKED is great for job queues. Deadlocks happen when two transactions lock rows in opposite order; Postgres kills one, so I lock in a consistent order, keep transactions short and retry on deadlock errors.

### task
Transfer **200** from Asha (account 1) to Meera (account 3) safely: in a transaction, first **lock both rows with `SELECT ... FOR UPDATE`** (in id order), then update both balances, then commit. Expected: Asha 800, Ravi 500, Meera 200.

### hints
1. After `BEGIN;` add `SELECT id, balance FROM accounts WHERE id IN (1, 3) ORDER BY id FOR UPDATE;`
