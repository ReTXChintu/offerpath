---
id: isolation
title: Isolation levels and MVCC
order: 7
minutes: 15
interviewWeight: 3
topics: [mysql, transactions, isolation levels, repeatable read, mvcc, lost update, select for update]
---

## step snapshot
title: REPEATABLE READ is not what you know from PostgreSQL
kind: predict
lang: mysql
minutes: 7
answer: 2

### concept
InnoDB keeps old versions of rows (**MVCC**), so a plain `SELECT` never waits for a writer. Which version you see depends on the isolation level:

| Level | A plain `SELECT` sees |
|---|---|
| `READ UNCOMMITTED` | changes that are not committed yet (dirty reads) |
| `READ COMMITTED` | what was committed when **this statement** started |
| `REPEATABLE READ` | what was committed at the transaction's **first read** |
| `SERIALIZABLE` | the latest row, and it locks what it reads |

MySQL's default is **REPEATABLE READ**; PostgreSQL's is READ COMMITTED. Two practical results:

- A long transaction in MySQL keeps showing old data. A script that opens a transaction and polls for a change never sees it.
- Only **plain** reads use the snapshot. `UPDATE`, `DELETE` and `SELECT … FOR UPDATE` always work on the **latest committed** row. These are called *current reads*.

That second point is the big difference. PostgreSQL's REPEATABLE READ stops you with "could not serialize access due to concurrent update". MySQL doesn't stop you: it quietly works on the newer row.

A **phantom** is a new row that appears when the same query runs again. For plain reads, the snapshot prevents it. For current reads, InnoDB prevents it with gap locks (next lesson).

```sql
SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;
SELECT @@transaction_isolation;
```

### interview
InnoDB's default level is REPEATABLE READ: plain SELECTs read from a snapshot taken at the first read, so they don't block and don't change during the transaction. But updates and locking reads always see the latest committed row. So a value I read earlier may be out of date when I update, and MySQL won't raise a serialization error as PostgreSQL does. I lock the row first, or do the change in one UPDATE.

### task
Product 7 has a stock of 10. Two sessions on a default MySQL server, in this order:

| | Session A | Session B |
|---|---|---|
| 1 | `START TRANSACTION;` | |
| 2 | `SELECT stock …` → 10 | |
| 3 | | `UPDATE products SET stock = 5 WHERE id = 7;` (committed at once) |
| 4 | `SELECT stock …` → 10 | |
| 5 | `UPDATE products SET stock = stock - 1 WHERE id = 7;` | |
| 6 | `SELECT stock …` → ? | |

What does session A read in line 6?

### choices
1. `9`: it goes on from the 10 it has seen
2. `10`: its snapshot never changes
3. `4`: the update worked on the latest row
4. Nothing: line 5 fails with a serialization error

### why
Line 4 is a plain read from the snapshot, so it still says 10. Line 5 is a current read: it takes the committed 5 and makes it 4. A transaction always sees its own changes, so line 6 says 4. PostgreSQL in REPEATABLE READ would have refused line 5.

## step lost-update
title: Two buyers, one stock
kind: code
lang: mysql
check: script
minutes: 8

### concept
A **lost update**: two transactions read the same value, both compute from it, and the second write overwrites the first. Being inside a transaction does **not** prevent it at MySQL's default level.

Three ways out:

1. **Compute in the database**: one `UPDATE` that changes the value relative to itself. The row lock makes the two run one after the other.

   ```sql
   UPDATE wallets SET coins = coins - 5 WHERE id = 3 AND coins >= 5;   -- then look at the affected rows
   ```

2. **Lock when you read** (pessimistic): `SELECT … FOR UPDATE`. The second transaction waits at its read, and then gets the **new** value. Use it when the app must decide something in between.
3. **A version column** (optimistic): `UPDATE … WHERE id = 3 AND version = 7`. Zero affected rows means somebody was faster: read again and retry.

`FOR UPDATE` holds the lock until `COMMIT` or `ROLLBACK`, so keep the transaction short, and never wait for a payment service or a person inside it. `FOR SHARE` lets others read-lock the same row, but not change it.

### interview
A transaction alone doesn't prevent lost updates in MySQL's REPEATABLE READ, because both transactions read from their snapshots. If I can, I do it in one atomic UPDATE with a condition and check the affected rows. If the code has to decide in between, I read with SELECT … FOR UPDATE, so the second buyer waits and sees the new stock.

### task
This script sells one piece of product 7. When two customers buy at the same moment, both read the same stock, and one sale is lost.

Fix it, so that two buyers at once always take **two** pieces, and so that the stock never goes below zero: with one piece left, only one of the two sales changes the stock.

### hints
1. Look at the moment of the read: the second buyer should not get a value while the first is still working with it.
2. The read can take the row's lock. Then the second buyer waits there until the first commits.
3. Or drop the read, and let a single update change the stock relative to its current value, with a condition that something is left.
