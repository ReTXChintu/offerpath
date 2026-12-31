---
id: from-postgres
title: MySQL when you know PostgreSQL
order: 1
minutes: 16
interviewWeight: 2
topics: [mysql, postgres-vs-mysql, auto increment, upsert]
---

## step quoting
title: Quotes that mean something else
kind: predict
lang: mysql
minutes: 4
answer: 1

### concept
Most SQL you know from PostgreSQL works in MySQL. The surprises are small and they bite on the first day:

| | PostgreSQL | MySQL |
|---|---|---|
| a text value | `'Pune'` | `'Pune'`, and also `"Pune"` |
| a name with odd letters | `"order"` | `` `order` `` (backticks) |
| join two texts | `a \|\| b` | `CONCAT(a, b)`; `\|\|` means OR |
| true and false | a real `BOOLEAN` | `TINYINT(1)`: 1 and 0 |
| match without case | `ILIKE` | `LIKE` (the default collation ignores case) |
| rows written | `RETURNING` | no such thing |
| page | `LIMIT 20 OFFSET 40` | the same, or `LIMIT 40, 20` (offset first) |
| a schema | a folder inside a database | the same thing as a database |

So in MySQL a **double-quoted word is text**, not a column. (A server can turn on the SQL mode `ANSI_QUOTES` to change that; almost none do.)

### interview
In MySQL, names are quoted with backticks, and double quotes make a string, unless the server runs with ANSI_QUOTES. Other differences I watch for when I come from PostgreSQL: there is no RETURNING, booleans are TINYINT(1), the two pipes mean OR, and text comparison ignores case by default because of the collation.

### task
A query is copied from a PostgreSQL project and run on a normal MySQL server. The first customer lives in Berlin, the second in London:

```sql
SELECT "city" FROM customers ORDER BY id LIMIT 2;
```

What comes back?

### choices
1. `Berlin` and `London`
2. The word `city`, twice
3. An error: unknown column `city`
4. An error: double quotes are not allowed

### why
`"city"` is the text value city, so each of the two rows returns that text. No error tells you, which makes it a nasty bug in a `WHERE`: a comparison with `"city"` compares with the word. Use backticks, or no quotes at all.

## step insert-id
title: No RETURNING: the id of the row you just wrote
kind: code
lang: mysql
check: script
minutes: 6

### concept
PostgreSQL fills ids from a **sequence**, a separate object. In MySQL the counter belongs to the table: one column per table can be `AUTO_INCREMENT`, and it must be the first column of an index (normally the primary key).

There is no `RETURNING`. After an `INSERT`, ask the connection:

```sql
INSERT INTO invoices (customer_id) VALUES (7);
SELECT LAST_INSERT_ID();      -- the id made by this connection's last INSERT
SET @invoice_id = LAST_INSERT_ID();   -- kept in a session variable
```

- It is **per connection**. Other people inserting at the same moment never change your value. (`SELECT MAX(id)` is wrong: it can return somebody else's row.)
- **Every** insert into a table with `AUTO_INCREMENT` moves it, also the insert into the *items* table. Save it if you need it twice.
- After an insert of several rows it is the id of the **first** one.
- In Node, `mysql2` gives you the same number as `result.insertId`.

As with sequences, a rolled back insert leaves a gap in the ids. Gaps are normal; never count rows by ids.

### interview
MySQL has no RETURNING, so after an INSERT I read LAST_INSERT_ID, or insertId in the Node driver. It belongs to my connection, so concurrent inserts can't mix it up, unlike SELECT MAX(id). I save it in a variable when I insert child rows, because the next AUTO_INCREMENT insert overwrites it.

### task
Customer 42 buys **2 of product 7** and **1 of product 12**. In one transaction:

1. add the order (status `pending`, created now);
2. add its two rows to `order_items`, each with the product's current price as `unit_price`.

Then end with a `SELECT` of `product_id`, `quantity` and `unit_price` of the new order's items. While your script runs, another customer places an order too.

The tables are `orders (id, customer_id, status, total, created_at)`, `order_items (id, order_id, product_id, quantity, unit_price)` and `products (id, name, category, price, stock)`. `total` can keep its default.

### hints
1. The highest id in the table may belong to the other customer's order. The connection itself remembers the id of its own last insert.
2. Save that id in a session variable right after adding the order, because adding items changes it.
3. The items can come from a select on products for the two ids, so the prices are the current ones.

## step upsert
title: Upsert: ON DUPLICATE KEY UPDATE
kind: code
lang: mysql
check: script
minutes: 6

### concept
PostgreSQL: `INSERT … ON CONFLICT (day) DO UPDATE SET n = EXCLUDED.n`. MySQL has its own form:

```sql
INSERT INTO visits (day, page, hits)
VALUES ('2026-03-01', '/home', 1) AS new
ON DUPLICATE KEY UPDATE hits = visits.hits + new.hits;
```

- You **don't name the key**: a clash on the primary key *or any unique index* starts the update part. With two unique indexes that can be the wrong one, so be careful there.
- `AS new` (MySQL 8.0.19+) names the row you tried to insert, like `EXCLUDED`. Older code writes `VALUES(hits)`, which is deprecated.
- The affected-rows count is odd on purpose: 1 for an inserted row, 2 for an updated one, 0 when nothing changed.

Two look-alikes to avoid:

- `REPLACE INTO` **deletes** the old row and inserts a new one: other columns are lost, and `ON DELETE CASCADE` children go with it.
- `INSERT IGNORE` skips duplicates, but it also turns **other** errors into warnings (a text that is too long gets cut).

### interview
MySQL's upsert is INSERT … ON DUPLICATE KEY UPDATE. It fires on any unique key, not one I name, and I refer to the new values through a row alias. It is one atomic statement, so there is no race between checking and inserting. I avoid REPLACE, which deletes the old row first, and INSERT IGNORE, which hides other errors too.

### task
`daily_units (day, product_id, units)` counts units sold; its primary key is `(day, product_id)`. On 2026-03-02 there is already a row for product 7, and none for product 8.

With **one** `INSERT`, record a sale of **3 units of product 7** and **5 units of product 8** on 2026-03-02: add to the row that exists, create the one that doesn't. The starter is what you would write in PostgreSQL.

### hints
1. The part after the values is different in MySQL, and you don't say which key it is about.
2. Give the inserted rows an alias, then set units to the stored units plus the alias's units.
