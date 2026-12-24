---
id: design
title: Schema design
order: 8
minutes: 12
interviewWeight: 2
topics: [sql, postgresql]
---

## step constraints
title: Constraints: PK, FK, UNIQUE, CHECK, NOT NULL
kind: code
lang: sql
check: script
minutes: 6

### concept
Constraints are rules the database **enforces for you**. Bad data is rejected, whatever app or script writes it.

```sql
CREATE TABLE reviews_demo (
  id          INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,         -- PK = UNIQUE + NOT NULL
  product_id  INT NOT NULL REFERENCES products(id) ON DELETE CASCADE, -- FK
  rating      INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title       TEXT NOT NULL DEFAULT '',
  UNIQUE (product_id, title)                                          -- composite unique
);
DROP TABLE reviews_demo;
```

| Constraint | Meaning |
|---|---|
| `PRIMARY KEY` | identifies a row: unique and not null. One per table. Creates an index. |
| `FOREIGN KEY ... REFERENCES` | the value must exist in the other table (referential integrity). |
| `UNIQUE` | no duplicates (NULLs are allowed many times, unless `NULLS NOT DISTINCT`, PG 15+). Creates an index. |
| `CHECK (...)` | the condition must not be false. |
| `NOT NULL` | a value is required. |
| `DEFAULT` | the value used when you don't give one (not a constraint, but related). |

### What happens when the parent row is deleted?
- `ON DELETE NO ACTION` / `RESTRICT` (default): the delete fails if children exist.
- `ON DELETE CASCADE`: children are deleted too (order -> order_items).
- `ON DELETE SET NULL`: the child's FK becomes NULL.

### Important: Postgres does NOT index foreign key columns automatically
The PK side has an index, but `orders.customer_id` does not get one. Without it, joins by customer are slower and deleting a customer scans all orders. Add indexes on FK columns you join or delete by. (MySQL InnoDB creates them automatically.)

Ids: `SERIAL` is the old way; `GENERATED ALWAYS AS IDENTITY` is the SQL-standard way (PG 10+). MySQL uses `AUTO_INCREMENT`.

### interview
Constraints keep data correct at the database level, whatever client writes. PK is unique and not null, FK enforces references with an ON DELETE rule like CASCADE or RESTRICT, UNIQUE prevents duplicates, CHECK validates values. In Postgres FK columns are not indexed automatically, so I index the ones I join or delete on.

### task
Create a table `reviews` with:
- `id`: an auto-generated primary key,
- `product_id`: required, references `products`, and the review is **deleted when its product is deleted**,
- `customer_id`: required, references `customers`,
- `rating`: required integer, only **1 to 5**,
- `body`: text, optional,
- a customer can review the same product **only once**.

The check inserts good and bad rows to test your rules.

### hints
1. `product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE`, `rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5)`, and at the end `UNIQUE (product_id, customer_id)`.

## step normalization
title: Normalization (1NF, 2NF, 3NF) and when to denormalize
kind: code
lang: sql
check: script
minutes: 6

### concept
**Normalization** = organise tables so each fact is stored **once**. This avoids *anomalies*:
- **Update anomaly**: a teacher's name is stored in 100 rows; you change 99 and forget one.
- **Insert anomaly**: you cannot add a course until a student enrols.
- **Delete anomaly**: the last student leaves and the course information is lost.

Look at `flat_enrollments` (try `SELECT * FROM flat_enrollments;`): student and course data repeat in every row.

### The normal forms (simple version)
- **1NF**: every cell holds **one value** (no lists like `'Databases, Networks'`), no repeating column groups (`phone1, phone2, phone3`), rows have a key.
- **2NF**: 1NF, and every non-key column depends on the **whole** key. With key `(student, course)`, `student_name` depends only on the student: move it to a `students` table.
- **3NF**: 2NF, and no non-key column depends on **another non-key column** (no transitive dependency). `teacher` depends on `course`, not on the enrollment: it belongs in `courses`.

Memory trick: every non-key column depends on "the key, the whole key, and nothing but the key".

(BCNF is a slightly stricter 3NF; rarely needed in interviews.)

### When to denormalize
Normalized = good for **writes and correctness**. But reads may need many joins. Denormalize on purpose when reads dominate and you measured a problem:
- store `orders.total` instead of summing items every time (like our schema does),
- counters (`products.review_count`), reporting tables, materialized views,
- JSONB for flexible attributes that are always read together.

The price: you must keep copies in sync (triggers, app code, or refresh jobs).

### interview
Normalization stores each fact once to avoid update, insert and delete anomalies: 1NF is atomic values, 2NF removes partial dependency on a composite key, 3NF removes transitive dependencies. I normalize to 3NF by default and denormalize deliberately for read performance, for example a stored order total or a materialized view, accepting the cost of keeping copies in sync.

### task
Split `flat_enrollments` into **3NF** tables and copy the data in:
- `students (id PK, name, email UNIQUE)`
- `courses (id PK, title UNIQUE, teacher)`
- `enrollments (student_id FK -> students, course_id FK -> courses, PRIMARY KEY (student_id, course_id))`

Then fill them with `INSERT ... SELECT DISTINCT ...` from `flat_enrollments`. Expected: 3 students, 3 courses, 7 enrollments.

### hints
1. After creating the tables:
   `INSERT INTO students (name, email) SELECT DISTINCT student_name, student_email FROM flat_enrollments;`
   Same idea for courses. For enrollments, join `flat_enrollments` to `students` (on email) and `courses` (on title) to find the ids.
