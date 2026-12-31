---
id: locks
title: Row locks, gap locks and deadlocks
order: 8
minutes: 32
interviewWeight: 3
topics: [mysql, innodb, locks, gap lock, next-key lock, deadlock, retry]
---

## step missing-index
title: One UPDATE that locks the whole table
kind: code
lang: mysql
check: script
minutes: 7

### concept
InnoDB locks **index entries, not rows as you think of them**. An `UPDATE` or `DELETE` locks every entry it **reads** on the way, not only the ones that match in the end.

So the index decides how much is locked:

- `WHERE id = 7`: one entry.
- `WHERE email = '…'` with an index on `email`: the matching entries, and a gap beside them.
- `WHERE email = '…'` with **no index**: MySQL walks the whole clustered index and, at the default level, keeps **every row locked** until the commit. One small `UPDATE` stops all writers.

PostgreSQL locks only the rows that match, so this surprises people who come from there. (`READ COMMITTED` in MySQL releases the rows that don't match.)

To see who waits for whom, while it happens:

```sql
SELECT * FROM sys.innodb_lock_waits;            -- waiting and blocking statements
SELECT * FROM performance_schema.data_locks;    -- every lock
```

A statement that waits longer than `innodb_lock_wait_timeout` (50 seconds) fails with error 1205. Only the **statement** is rolled back then, not the transaction.

### interview
InnoDB locks the index entries it scans, not just the rows that match. If the WHERE of an UPDATE has no index, it locks every row at the default isolation level, and all other writers wait. So when I see lock wait timeouts, I check sys.innodb_lock_waits for the blocking statement, and then whether its WHERE uses an index.

### task
The support team cancels a customer's pending orders:

```sql
UPDATE orders SET status = 'cancelled' WHERE customer_id = 42 AND status = 'pending';
```

While that transaction is open, nobody else can change **any** order. Create an index, so that other customers' orders stay free. The starter's index helps a little: try it.

### hints
1. The statement locks what it reads. Which column brings it to the fewest rows?
2. Ten percent of all orders are pending, but a customer has only about six orders.

## step gap-lock
title: Locking rows that don't exist
kind: predict
lang: mysql
minutes: 6
answer: 1

### concept
To stop phantoms for locking reads, REPEATABLE READ also locks the **space between index entries**:

- a **record lock** locks one index entry;
- a **gap lock** locks the space before an entry, so nobody can **insert** there;
- a **next-key lock** is both: the entry and the gap before it. It is what InnoDB uses for a range scan.

Gap locks don't conflict with each other: two transactions can hold the same gap. They only stop inserts. That makes a classic trap. Two sessions both check "is this free?" with `FOR UPDATE`, both get the gap, and then both try to insert: each waits for the other. A deadlock.

A lookup with a **unique** index that finds its row locks just that record, no gap. `READ COMMITTED` turns gap locks off (except for duplicate and foreign key checks), which is why some teams with many writers choose it.

To really prevent two equal rows, use a **unique index** and handle the duplicate error.

### interview
A next-key lock is a record lock plus a lock on the gap before it. At REPEATABLE READ, InnoDB takes them for range conditions in updates and locking reads, so nobody can insert a phantom into the range. The price is that inserts wait although no existing row conflicts. Lookups by a unique key take only the record lock, and READ COMMITTED mostly drops gap locks.

### task
`bookings (id, room)` has a normal, not unique, index on `room`. The table holds two rows: rooms **10** and **20**. Default isolation level.

| | Session A | Session B |
|---|---|---|
| 1 | `START TRANSACTION;` | |
| 2 | `SELECT * FROM bookings WHERE room = 15 FOR UPDATE;` → no rows | |
| 3 | | `INSERT INTO bookings (room) VALUES (12);` |

What happens in line 3?

### choices
1. The row is inserted: session A found nothing, so it locked nothing
2. It waits until session A commits or rolls back
3. It is inserted, because room 12 is not room 15
4. It fails at once with a duplicate key error

### why
Room 15 would sit between 10 and 20, so A's locking read locks that whole gap. Room 12 belongs to the same gap, and the insert waits. Room 25 would go in at once. With `READ COMMITTED`, A would lock nothing here.

## step lock-order
title: A deadlock, and the order that prevents it
kind: code
lang: mysql
check: script
minutes: 8

### concept
A **deadlock**: transaction 1 holds row A and wants B; transaction 2 holds B and wants A. Neither can go on. InnoDB notices at once, picks a victim (usually the transaction that changed fewer rows) and rolls it back completely with

```
ERROR 1213 (40001): Deadlock found when trying to get lock; try restarting transaction
```

Deadlocks are normal on a busy server. You make them **rare**, and you **retry** the ones that remain.

How to make them rare:

- take locks **always in the same order**, for example by ascending id. Then the second transaction waits at the first row, holding nothing the other needs;
- lock everything you need at the start, in one statement;
- keep transactions short, and make sure the `WHERE` uses an index.

```sql
SELECT id FROM seats WHERE id IN (31, 12) ORDER BY id FOR UPDATE;   -- locks 12, then 31
```

### interview
A deadlock is two transactions each waiting for a lock the other holds. InnoDB detects it immediately and rolls one back with error 1213. I prevent most of them by always locking rows in the same order, for example by ascending id, and by keeping transactions short with good indexes. The rest I handle by retrying the whole transaction.

### task
This script moves `@amount` from the account `@from` to the account `@to`. (The check sets the three variables before it runs your script.)

When one customer sends money from 1 to 2 while another sends from 2 to 1, one of them gets a deadlock. Change the script so that this can't happen, whatever the two account numbers are.

### hints
1. The two transfers touch the same two rows, in opposite order. Which order could both of them use?
2. Before changing anything, take the locks of both accounts in one statement, sorted by id.

## step read-deadlock
title: Reading a deadlock report
kind: predict
lang: mysql
minutes: 5
answer: 2

### concept
`SHOW ENGINE INNODB STATUS` prints a long report; the part `LATEST DETECTED DEADLOCK` keeps the last one. (Turn on `innodb_print_all_deadlocks` to write all of them to the error log.) How to read it:

1. For each transaction, find the **statement**, the lock it **HOLDS** and the one it is **WAITING FOR**.
2. Note the **index** and the lock mode: `locks rec but not gap` is a record lock, `gap before rec` a gap lock, and only `lock_mode X` a next-key lock.
3. Cross them: 1 waits for what 2 holds, and the other way round.
4. The last line says who was rolled back.

The report shows only the **last statement** of each transaction. The lock it holds usually comes from an **earlier** one, so you need the code to see the whole story.

### interview
I run SHOW ENGINE INNODB STATUS and read the latest detected deadlock: for each transaction the statement, the lock it holds and the one it waits for, and on which index. The held lock normally comes from an earlier statement of the transaction, so I go to the code and look for the two paths that lock the same rows in a different order.

### task
From a real report (shortened):

```
*** (1) TRANSACTION:
UPDATE accounts SET balance = balance + 100 WHERE id = 2
*** (1) HOLDS THE LOCK(S):
index PRIMARY of table accounts lock_mode X locks rec but not gap   (record: id 1)
*** (1) WAITING FOR THIS LOCK TO BE GRANTED:
index PRIMARY of table accounts lock_mode X locks rec but not gap waiting   (record: id 2)
*** (2) TRANSACTION:
UPDATE accounts SET balance = balance + 100 WHERE id = 1
*** (2) HOLDS THE LOCK(S):
index PRIMARY of table accounts lock_mode X locks rec but not gap   (record: id 2)
*** (2) WAITING FOR THIS LOCK TO BE GRANTED:
index PRIMARY of table accounts lock_mode X locks rec but not gap waiting   (record: id 1)
*** WE ROLL BACK TRANSACTION (2)
```

What do you conclude?

### choices
1. An index is missing: both updates scan the table
2. Gap locks are the problem; `READ COMMITTED` fixes it
3. Both transactions lock the same two rows, in opposite order
4. Transaction 1 forgot its `COMMIT`

### why
Both use the primary key and lock single records ("rec but not gap"), so neither an index nor a gap is the problem. Transaction 1 has row 1 and wants 2, transaction 2 has 2 and wants 1. The fix is one order for both, and a retry for safety.

## step retry
title: Retrying a transaction from Node
kind: code
lang: javascript
check: script
minutes: 6

### concept
After a deadlock the whole transaction is gone, so repeating the last statement is wrong: run **all of it** again, from the first read. In Node, with `mysql2`:

```js
const conn = await pool.getConnection();   // a transaction needs ONE connection, not the pool
try {
  await conn.beginTransaction();
  // … work with conn …
  await conn.commit();
} finally {
  conn.release();                          // always, or the pool runs dry
}
```

Which errors to retry:

- `1213` (`ER_LOCK_DEADLOCK`): yes. MySQL has already rolled back.
- `1205` (`ER_LOCK_WAIT_TIMEOUT`): yes, but **only the statement** was rolled back. Send a `ROLLBACK` yourself first.
- Everything else (a duplicate key, a syntax error): no. It will fail again.

The work may run more than once, so it must have **no side effects outside the database**: send the email after the commit. Limit the number of tries, and wait a little between them, with some randomness.

### interview
I wrap transactions in a helper that takes one connection, begins, runs the work and commits. On error 1213 or 1205 it rolls back and runs the whole callback again, a few times, with a short random delay. Other errors are rethrown after a rollback. The connection is released in finally, and side effects like emails happen only after the commit.

### task
Write `withRetry(pool, work, attempts = 3)`:

- it takes one connection, begins a transaction, awaits `work(conn)`, commits, and returns what `work` returned;
- when `work` or the commit fails with error `1213` or `1205` (the number is in `err.errno`), it rolls back and runs `work` again, at most `attempts` times in total; then it throws the last error;
- any other error: roll back and throw it, with no second try;
- the connection goes back to the pool in every case.

### hints
1. Put the attempts in a loop. Inside it, the try block does the whole transaction and returns.
2. In the catch part, always roll back first. Then decide: is it one of the two numbers, and are there attempts left?
3. Release the connection in a finally, outside the loop if you use one connection for all attempts.
