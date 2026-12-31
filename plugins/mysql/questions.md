# MySQL interview questions

Short model answers, for someone who knows PostgreSQL. Say them in your own words, and only claim what you have really done.

## Basics and differences

### 1. You have worked with PostgreSQL. What is different in MySQL?
Backticks quote names, and double quotes make a string. There is no `RETURNING`, so I read `LAST_INSERT_ID()` or the driver's `insertId`. Upserts use `ON DUPLICATE KEY UPDATE`. Text comparison ignores case by default. DDL commits by itself, so a migration can't be rolled back. The default isolation level is REPEATABLE READ, not READ COMMITTED. And InnoDB stores the table inside the primary key, so the choice of the key matters more.

### 2. DATETIME or TIMESTAMP?
`TIMESTAMP` is a moment: it is converted from the session's time zone to UTC and back, and it ends in January 2038. `DATETIME` stores the date and time as written, without a zone. I use one of two rules for a whole project: `TIMESTAMP`, or `DATETIME` where every writer uses UTC.

### 3. What is strict mode, and why do you check it?
In strict mode MySQL refuses a value that doesn't fit. Without it, it cuts the text or takes the nearest number and only raises a warning. It has been on by default since 5.7, but old apps often turn it off in the connection. In an old system I check `@@sql_mode` first, because data may have been truncated for years.

### 4. utf8 or utf8mb4? And what does "ai_ci" mean?
`utf8mb4`, always: MySQL's old `utf8` stores at most three bytes per character, so emoji fail. The end of a collation's name says how texts are compared: `ai_ci` ignores accents and case, `as_cs` respects both. With the default, `José` equals `jose`, also in a unique index, so codes and tokens need their own collation.

### 5. InnoDB or MyISAM?
InnoDB: transactions, row locks, crash recovery and foreign keys. MyISAM has none of them and locks whole tables. The dangerous part is that `ROLLBACK` on a MyISAM table does nothing and raises no error. I convert old tables with `ALTER TABLE … ENGINE = InnoDB`.

## Indexes and queries

### 6. What is a clustered index?
In InnoDB the rows themselves are stored in the primary key's B-tree, in key order. A secondary index holds its columns plus the primary key, so a lookup through it walks two trees. That is why a small, growing primary key is good, and why a query that needs only indexed columns and the id is fast.

### 7. Why can a UUID be a bad primary key?
A random UUID puts each new row somewhere in the middle of the table: pages split, the table grows, and the cache works badly. As `CHAR(36)` it is also copied into every secondary index. I keep a `BIGINT AUTO_INCREMENT` as the key and a UUID in a unique `BINARY(16)` column for the outside, or use a time-ordered UUID.

### 8. How do you read EXPLAIN?
One line per table, in the order they are read. I look at `type` (`ALL` is a full table scan, `index` a full index scan, `ref` and `range` are good), `key` (the index used), `rows`, and `Extra`: "Using filesort" and "Using temporary" on many rows are bad, "Using index" means a covering index. `EXPLAIN ANALYZE` runs the query and shows the real rows and times.

### 9. How do you choose the column order of a composite index?
Equality columns first, then the column of the range or the sort. The index serves every leftmost part of its columns. If the query sorts in mixed directions, I need a descending column in the index, which MySQL supports since 8.0.

### 10. Name reasons why MySQL doesn't use an index.
A function on the column; a text column compared with a number, which MySQL converts silently; a `LIKE` that starts with a wildcard; a missing first column of a composite index; different collations in a join; or so many matches that reading the table is cheaper. In MySQL 8 the index may also be invisible.

### 11. How do you paginate a big table?
`OFFSET` reads and throws away everything before the page. I continue after the last row instead, with the sort column and the id as a tie-breaker. In MySQL I write the condition out, because a row comparison with less-than gives the right rows but doesn't use the index to find the start.

## Transactions and locks

### 12. What does REPEATABLE READ mean in InnoDB?
Plain `SELECT`s read from a snapshot taken at the first read of the transaction. Updates and `SELECT … FOR UPDATE` always work on the latest committed row, and take next-key locks for ranges, so no phantom can be inserted. Unlike PostgreSQL, MySQL doesn't fail with a serialization error, so I must lock before I read a value I will change.

### 13. What is a gap lock?
A lock on the space between two index entries: nobody can insert there. A next-key lock is the entry plus the gap before it. They prevent phantoms, but they also make inserts wait although no row conflicts. READ COMMITTED mostly turns them off.

### 14. What is a deadlock, and what do you do about it?
Two transactions wait for each other's locks. InnoDB detects it at once and rolls one back with error 1213. I lock rows always in the same order, keep transactions short, make sure the `WHERE` has an index, and retry the whole transaction a few times.

## Scenarios

### 15. The orders page got slow after a release. What do you check?
First what changed: a new query, a new filter, or simply more data. I find the statement in the slow query log or in `sys.statement_analysis`, and compare the rows examined with the rows sent. Then `EXPLAIN`: a full scan, a filesort, an index that is possible but not used. Typical causes are a new filter without an index, a function or a wrong parameter type on an indexed column, or an ORM that now sends one query per row. I fix it, compare the plan before and after, and watch the log.

### 16. Users report "Lock wait timeout exceeded". Where do you look?
Somebody holds a lock for a long time. While it happens I look at `sys.innodb_lock_waits`: it shows the waiting and the blocking statement. The usual causes are a transaction left open while the app calls another service, a big update in one piece, or an update whose `WHERE` has no index and locks the whole table. The fix is there, not in a longer timeout.

### 17. You must add a column and change a column's type in a table with 200 million rows. How?
Adding a column is instant, and I say `ALGORITHM = INSTANT`, so MySQL refuses if it isn't. Changing a type copies the table and blocks writes, so I use `gh-ost` or `pt-online-schema-change`, or add a new column, fill it in small batches, and switch the code. I check for long transactions first, because the `ALTER` waits for them and everybody queues behind it. And I try it on a copy to know how long it takes.

### 18. A user saves a form, and the old value is back after the reload. Why?
If reads go to a replica, it is probably replication lag: the replica hasn't applied the change yet. I check `Seconds_Behind_Source`. For this user I read from the source right after a write, or wait for the transaction on the replica. I also look for what makes the replica late, often one huge update. If there is no replica, I would look at a cache.

### 19. Somebody ran DELETE without WHERE in production. What now?
Stop the app from writing, so it doesn't get worse. A replica doesn't help, because it has run the `DELETE` too. I restore the last backup to **another** server, replay the binary logs up to just before the `DELETE`, check the data, and copy the lost rows back. Afterwards: fewer people with write access, and a regular restore test.

### 20. The product search uses LIKE '%word%' and takes three seconds. What do you do?
An index can't help with a leading wildcard. For whole words, a `FULLTEXT` index with `MATCH … AGAINST` is often enough. I keep in mind that words under three letters are not indexed. If they need typo tolerance, parts of words or good ranking, a search engine such as OpenSearch is the right tool, fed from the database.

### 21. Ten workers take jobs from one table, and they are as slow as one. Why?
They claim with `SELECT … FOR UPDATE`, and all want the same first row, so they wait for each other. `SKIP LOCKED` lets each take the next free one. The claim must be a short transaction: mark the job as running, commit, and only then work. And an index on the status and the run time keeps the claim fast when millions of finished jobs are in the table.

### 22. A report must not disturb the live system, but it reads millions of rows. Options?
Run it on a replica, if a few seconds of lag are fine. A covering index can make it read much less. If the numbers are asked for all day, I keep a summary table, updated by a job. A plain `SELECT` takes no row locks in InnoDB, but a very long one keeps old row versions alive and slows others down, so I avoid hour-long transactions on the source.
