---
id: operations
title: Schema changes, replicas and backups
order: 11
minutes: 19
interviewWeight: 3
topics: [mysql, online ddl, schema migration, replication, replication lag, read replica, backup, mysqldump, point in time recovery]
---

## step online-ddl
title: Changing a big table while people use it
kind: code
lang: mysql
check: script
minutes: 8

### concept
An `ALTER TABLE` can work in three ways, from cheap to expensive:

| `ALGORITHM` | What happens | Examples |
|---|---|---|
| `INSTANT` | only the table's description changes, in milliseconds | add a column, change a default, rename a column |
| `INPLACE` | InnoDB does the work inside; writes usually go on | add an index, make a `VARCHAR` a little longer |
| `COPY` | a new table is filled row by row; **writes wait** | change a column's type |

MySQL picks the cheapest one it can. On a big table, don't let it choose in silence: **say what you expect**, and it refuses instead of blocking the site for an hour.

```sql
ALTER TABLE products ADD COLUMN color VARCHAR(20) NULL, ALGORITHM = INSTANT;
ALTER TABLE products ADD INDEX idx_stock (stock), ALGORITHM = INPLACE, LOCK = NONE;
```

Things to know:

- One `ALTER` with several changes uses the method of the **most expensive** one.
- A `VARCHAR` can grow in place only while its maximum length stays on the same side of **256 bytes**. With `utf8mb4` (4 bytes per character) that is 63 characters: 20 to 60 is cheap, 20 to 80 copies the table.
- Every `ALTER`, also an instant one, needs a short **metadata lock**. One long open transaction on the table makes it wait, and **all later queries queue up behind it**. Set a short `lock_wait_timeout` and try again.
- DDL **commits by itself** in MySQL. You can't roll back a migration halfway, as you can in PostgreSQL.
- For changes that need a copy: `gh-ost` or `pt-online-schema-change`. They fill a shadow table in small steps and swap the names.

### interview
Before an ALTER on a big table I check which algorithm it can use, and I write ALGORITHM and LOCK explicitly, so MySQL refuses instead of silently copying the table. Adding a column is instant, adding an index is in place and allows writes, changing a type copies the table and blocks writes. For those I use gh-ost or pt-online-schema-change. I also watch for long transactions, because the ALTER waits for a metadata lock and blocks everybody behind it.

### task
A release needs two changes to `orders`, which is big and always in use:

- a new column `coupon_code VARCHAR(20)`, which may be missing;
- an index on `customer_id`.

Make both changes, so that the new column does **not** rebuild the table. The starter puts them in one statement: run it and read the error.

### hints
1. The two changes can't use the same method. What does that mean for one statement that holds both?
2. Two statements: ask for the cheapest algorithm for the column, and for the one that allows writes for the index.

## step replica-lag
title: "\"I saved it, and it's gone\""
kind: predict
lang: mysql
minutes: 6
answer: 2

### concept
**Replication**: the *source* server writes every change to its **binary log**; the *replicas* fetch it and apply it. (Before 8.0 the words were master and slave. You will still meet them.) By default it is **asynchronous**: the source commits without waiting for the replicas.

What it is for: reads on more machines, a standby for a failure, backups without loading the source. What it is **not** for: more writes, since every replica has to do every write too.

The price is **replication lag**: a replica is behind, by milliseconds normally, by minutes after a huge `UPDATE` or `ALTER`. `SHOW REPLICA STATUS` shows it as `Seconds_Behind_Source`.

So a user who saves and reads from a replica at once may see the old data. Ways out:

- after a write, read from the **source** for this user for a few seconds, or for this page;
- let the replica wait until it has your transaction (`WAIT_FOR_EXECUTED_GTID_SET`);
- return the saved data from the write request, and don't read it again.

**Semi-synchronous** replication makes the commit wait until one replica has *received* the change. You lose no data when the source dies, but the replica may still not have *applied* it, so lag remains.

### interview
MySQL replication is asynchronous by default: the replicas replay the source's binary log, so they can lag behind. Replicas scale reads, not writes. For read-your-own-writes I route a user's reads to the source for a short time after a write, or wait for the GTID on the replica. I monitor Seconds_Behind_Source and keep big updates in small batches, because one huge transaction makes every replica late.

### task
The app writes to the source and reads from a replica. After a release, users complain: "I change my address, the page reloads, and the old address is back. A minute later it is right." The error log is empty. What do you change?

### choices
1. Add an index on the address table, because the `UPDATE` is too slow
2. Turn on semi-synchronous replication, because then the replica always has the newest data
3. Read from the source for that user right after a write
4. Set the isolation level of the replica to `SERIALIZABLE`

### why
The write works, the read is too early: that is replication lag. Reading your own write from the source fixes it for the one who notices. Semi-synchronous only promises that a replica has received the change, not that a query there already sees it.

## step backups
title: Which backup saves you?
kind: predict
lang: mysql
minutes: 5
answer: 3

### concept
Two kinds of backup:

- **Logical** (`mysqldump`, `mydumper`, MySQL Shell's dump): SQL or data files. Works across versions, and you can restore one table. Slow to restore, because every row is inserted and every index built again.
- **Physical** (Percona XtraBackup, MySQL Enterprise Backup, the clone plugin, a disk snapshot): the data files themselves. Fast for hundreds of gigabytes, but only for the same major version.

`mysqldump` has one option you must know: **`--single-transaction`**. It reads everything from one snapshot, so InnoDB tables are consistent and writers don't wait. Without it, the dump **locks** the tables while it reads them.

Both kinds give you last night. For "two minutes before the mistake" you also need the **binary logs** since the backup: restore the backup, then replay the logs up to that moment. That is **point-in-time recovery**.

A **replica is not a backup**: a `DELETE` without a `WHERE` reaches it within a second. And a backup nobody has ever restored is only a hope: test it, and measure how long it takes.

### interview
For small databases I use mysqldump with --single-transaction, so it is consistent and doesn't block writes. For big ones a physical backup, because restoring a dump takes too long. Together with the binary logs I can recover to a point in time. A replica doesn't replace a backup, since a wrong DELETE is replicated too. And I test the restore regularly.

### task
A shop has 400 GB in InnoDB. The rules: after a mistake, the site must be back within **about an hour**, and at most **five minutes** of data may be lost. At 15:40 somebody runs a `DELETE` without a `WHERE`. Which plan holds?

### choices
1. A nightly `mysqldump` with `--single-transaction`
2. Two replicas in different data centres
3. A nightly physical backup
4. A nightly physical backup, plus the binary logs copied away all the time

### why
Only the last one can go back to 15:39: restore the files, then replay the binary logs up to the `DELETE`. The third loses the whole day, the replicas have run the `DELETE` too, and loading a 400 GB dump takes many hours.
