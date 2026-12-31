---
id: types-and-text
title: Types, text and strict mode
order: 2
minutes: 18
interviewWeight: 2
topics: [mysql, collation, utf8mb4, strict mode, datetime, timestamp, decimal, enum]
---

## step case-sensitive
title: Collations: when 'SAVE10' equals 'save10'
kind: code
lang: mysql
check: script
minutes: 6

### concept
A text column has a **character set** (which characters it can store) and a **collation** (how texts are compared and sorted).

- **Character set**: use `utf8mb4`, the default since MySQL 8.0. MySQL's old `utf8` is `utf8mb3`: at most 3 bytes per character, so an emoji or some names don't fit. If you find `utf8` in an old schema, it is that one.
- **Collation**: the default is `utf8mb4_0900_ai_ci`. The end of the name is what matters: `ai` = accent insensitive, `ci` = case insensitive. So `'José' = 'jose'` is **true**, in `WHERE`, in `JOIN`, in `GROUP BY` and in a `UNIQUE` index.

PostgreSQL compares text exactly unless you ask otherwise; MySQL is the other way round. For names and emails the default is handy (no `lower(email)` index needed). For codes, tokens and file names it is wrong. Give those columns their own collation:

```sql
file_name VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs NOT NULL   -- exact accents and case
token     VARCHAR(64)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL              -- compared byte by byte
```

`ALTER TABLE … MODIFY` **replaces the whole definition** of a column. What you don't repeat (such as `NOT NULL` or a default) is gone.

A join between columns with different collations fails ("Illegal mix of collations") or can't use its index, so keep both sides the same.

### interview
MySQL's default collation, utf8mb4_0900_ai_ci, ignores case and accents, so a unique index treats SAVE10 and save10 as duplicates. For codes and tokens I set a case-sensitive or binary collation on that column. And I use utf8mb4, because MySQL's old utf8 stores only three bytes per character and can't hold emoji.

### task
`coupons (id, code, title)` has a unique index on `code`. Marketing wants `SAVE10` and `save10` to be two different coupons.

Change the table so that `code` is compared **with case**, while `title` keeps the default collation (its search should still ignore case). `code` must stay unique and required.

### hints
1. The collation belongs to the column, not to the unique index, so change the column.
2. Look at the letters at the end of the collation's name: you want the one that is sensitive to case.
3. Changing a column replaces its full definition, so repeat that it can't be null.

## step strict-mode
title: Strict mode and silent truncation
kind: predict
lang: mysql
minutes: 4
answer: 2

### concept
Old MySQL had a bad name for "fixing" your data: a text that was too long got cut, a number that was too big became the largest that fits, a wrong date became `0000-00-00`. You only got a **warning**, which nobody reads.

Since MySQL 5.7, **strict mode** is on by default (`STRICT_TRANS_TABLES` in `sql_mode`): such a write is an **error** and nothing is stored. But `sql_mode` is a setting, per server and per session. Old applications often turn it off, sometimes in the connection code:

```sql
SELECT @@sql_mode;             -- look for STRICT_TRANS_TABLES
SET SESSION sql_mode = '';     -- what an old app may do
```

Another part of the default, `ONLY_FULL_GROUP_BY`, refuses a query that selects a column which is neither grouped nor aggregated. Before it, MySQL picked a value from *some* row.

### interview
In strict mode, the default since 5.7, MySQL rejects values that don't fit. Without it, it stores the nearest value it can and only raises a warning, so data is lost silently. When I take over an old MySQL app I check sql_mode first, on the server and in the connection settings, because turning strict mode on may show writes that have been truncated for years.

### task
An old app connects with strict mode **off**:

```sql
SET SESSION sql_mode = '';
CREATE TABLE stock (name VARCHAR(5), qty TINYINT UNSIGNED);
INSERT INTO stock VALUES ('Keyboard', 300);
SELECT * FROM stock;
```

`TINYINT UNSIGNED` holds 0 to 255. What does the `SELECT` return?

### choices
1. Nothing: the `INSERT` fails with "Data too long for column 'name'"
2. `Keyboard`, `300`: the limits are only hints
3. `Keybo`, `255`, and the `INSERT` reported two warnings
4. `NULL`, `NULL`, because neither value fits

### why
Without strict mode MySQL adjusts each value to the nearest one that fits and raises a warning. With the default mode the same `INSERT` fails with error 1406 and stores nothing.

## step payments-table
title: Money, flags and moments in time
kind: code
lang: mysql
check: script
minutes: 8

### concept
Types with a trap:

- **Money**: `DECIMAL(12,2)` is exact. `FLOAT` and `DOUBLE` are not: 0.1 + 0.2 is not 0.3.
- **True or false**: `BOOLEAN` is only another name for `TINYINT(1)`. It stores 0 and 1 (and lets a 7 in), and Node gets a number, not `true`.
- **`DATETIME`**: a date and a clock time, exactly as written, with no time zone. Range up to the year 9999.
- **`TIMESTAMP`**: a moment. MySQL converts it from the **session's time zone** to UTC when it stores it, and back when it reads it. It ends on **2038-01-19**.
- **`DATE`**: a calendar day, for a birthday or a due date.
- **`ENUM('card','cash')`**: small and readable, but the list is part of the table. A new value needs an `ALTER TABLE`, it sorts by position in the list and not by name, and in non-strict mode a wrong value becomes `''`. Fine for a list that never changes; otherwise use a `VARCHAR` with a check, or a small table.

PostgreSQL's `timestamptz` is closest to `TIMESTAMP`. Many teams use `DATETIME` and always write UTC into it: that also works, if **every** writer keeps the rule.

### interview
I use DECIMAL for money and TINYINT(1) for flags. TIMESTAMP is converted between the session time zone and UTC but ends in 2038; DATETIME stores what I write, with no zone. So I either use TIMESTAMP, or DATETIME with the rule that everything is UTC. I avoid ENUM for lists that grow, because adding a value means altering the table.

### task
Create the table `payments`:

- `id`: the primary key, numbered by MySQL;
- `amount`: money, exact, up to 99,999,999.99;
- `method`: `card`, `upi`, `apple_pay` … a new one appears every few months, without a schema change;
- `is_refund`: a flag, off unless set;
- `paid_at`: the **moment** of payment. Clients connect with different time zones, and each must see that moment in its own time;
- `due_on`: a calendar day, which may be missing.

Everything except `due_on` is required. The starter has a first draft with four mistakes.

### hints
1. Go through the four traps: the money type, the list of methods, the moment in time, and the default of the flag.
2. Only one of MySQL's two date-and-time types is converted between the session's time zone and UTC.
3. For the amount, count all digits first, then the digits after the point.
