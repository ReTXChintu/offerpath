---
id: sqlalchemy
title: SQLAlchemy 2 and Alembic
order: 8
minutes: 31
interviewWeight: 3
topics: [sqlalchemy, alembic, orm, n+1 queries, database migrations]
---

## step models-and-session
title: Models, a session and a constraint
kind: code
lang: python
check: lib
minutes: 13

### concept
SQLAlchemy has two layers: **Core**, a query builder like Knex or Drizzle, and the **ORM** on top, which maps classes to tables like TypeORM's data mapper. Since version 2, models are typed and both layers share `select()`:

```python
from sqlalchemy import ForeignKey, String, UniqueConstraint, select
from sqlalchemy.orm import Mapped, mapped_column, relationship

class Book(Base):
    __tablename__ = "books"
    __table_args__ = (UniqueConstraint("author_id", "title"),)        # a tuple: mind the comma

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))                   # NOT NULL, because it isn't str | None
    author_id: Mapped[int] = mapped_column(ForeignKey("authors.id"))
    pages: Mapped[int | None]
    author: Mapped["Author"] = relationship(back_populates="books")   # no column: how to reach the other row

session.get(Book, 7)                                                  # by primary key, or None
session.scalars(select(Book).where(Book.pages > 100).order_by(Book.id)).all()
```

The **session** is a unit of work, like Hibernate's. It collects changes and writes them on `flush()`, which `commit()` does first. It also keeps one object per row, so reading the same row twice gives the same object.

Older code uses `session.query(Book).filter(...)`. It still works, and you will meet it.

**Duplicates belong to the database.** "Is there one already? No? Then insert" has a gap between the question and the insert, and two requests fit into it. Put a unique constraint on the table, try the insert, and turn the `IntegrityError` into a 409. After a failed flush the session has to be **rolled back** before it can be used again.

### interview
The session is a unit of work: it tracks the objects I load, and writes the changes when I commit. I use one session per request. For uniqueness I rely on a constraint in the database and translate the integrity error into a 409, because checking first and inserting afterwards has a race. After that error the session must be rolled back before anything else runs on it.

### task
`db.py` (given) has the engine, `Base`, and `SessionDep`. `Company` is done. Write:

- `Job`, table `jobs`: `id`; `title`, up to 120 characters; `company_id`, a foreign key; `status`, `"open"` by default; a `company` relationship that pairs with `Company.jobs`; and a unique constraint: one title per company;
- `POST /jobs`: **201** with the job, **404** for an unknown company, **409** when the constraint refuses it;
- `GET /jobs`: all jobs by id, or only those with `?status=`;
- `GET /jobs/{job_id}`: the job or a **404**.

`JobOut` is the response model.

### hints
1. Look at Company for the style. A default that Python fills in is an argument of the column.
2. For the new job: look up the company first, then add, then commit inside a try.
3. In the branch for the integrity error, roll back first, then raise the 409.
4. Build the select step by step: start with the order, and add the condition only when a status was given.

## step n-plus-one
title: Eleven queries for one page
kind: code
lang: python
check: lib
minutes: 9

### concept
A relationship is **lazy** by default: touching `book.author` sends a query, for each book. That is the N+1 problem you know from TypeORM and from GraphQL resolvers. Say up front what you will need:

```python
from sqlalchemy.orm import joinedload, selectinload

select(Book).options(joinedload(Book.author))        # to-one: a JOIN in the same query
select(Author).options(selectinload(Author.books))   # to-many: a second query, WHERE author_id IN (...)
```

- `selectinload` for lists. A join would repeat the parent's row for each child, and break `LIMIT`.
- `joinedload` for a single related row.
- `raiseload("*")` turns each forgotten lazy load into an error. Good in tests, and in async code.

When you only need a number, don't load the rows at all: count in SQL.

### interview
A lazy relationship in a loop gives one query for the list and one more for each row. I load what the page needs up front: a select-in load for collections, a joined load for single relations. I find it by logging the SQL or counting statements in a test, not by reading code, because the loop often hides in the serializer.

### task
Both routes give the right answer with far too many statements. Get `GET /companies` down to **2** and `GET /jobs` down to **at most 2**, whatever the number of rows, with the same JSON.

### hints
1. The loops can stay as they are. Only the two selects have to say what else to load.
2. A company has many jobs, and a job has one company: the two routes need different loaders.
3. Options are added to the select with its options method, and they name the relationship on the class.

## step lazy-load-async
title: The same code with an async session
kind: predict
lang: python
answer: 2
minutes: 4

### concept
`create_async_engine` and `AsyncSession` give you the same ORM with an async driver (`asyncpg`, `aiosqlite`). Each call that talks to the database is awaited:

```python
@app.get("/jobs/{job_id}")
async def get_job(job_id: int, session: AsyncSessionDep):
    job = await session.get(Job, job_id)          # Job.company is a normal, lazy relationship
    return {"title": job.title, "company": job.company.name}
```

### task
The job exists and has a company. What happens?

### choices
1. It works, and sends two queries
2. It works, but `company` in the answer is `null`
3. It is a 500: `MissingGreenlet`, because the lazy load can't be awaited
4. It works, and blocks the event loop during the second query

### why
`job.company` is a plain attribute, so there is no place to write `await`. The lazy load would have to do I/O in the middle of synchronous code, and SQLAlchemy refuses: `MissingGreenlet: greenlet_spawn has not been called … Was IO attempted in an unexpected place?`

The same error comes from reading an attribute **after a commit**, because a commit expires all loaded values and the next read would fetch them again. That is why async code sets `expire_on_commit=False`.

The fix is the one from the last step: load it up front with `joinedload` or `selectinload`, or `await session.refresh(job, ["company"])`.

### interview
With an async session, lazy loading doesn't work: an attribute can't be awaited, so SQLAlchemy raises MissingGreenlet instead of blocking quietly. I load relations explicitly with a select-in or joined load, and create the session with expire_on_commit off, or the first attribute read after a commit fails in the same way.

## step alembic-rename
title: What does autogenerate see?
kind: predict
lang: python
answer: 1
minutes: 4

### concept
**Alembic** is the migration tool for SQLAlchemy. A migration is a Python file with `upgrade()` and `downgrade()`, and each one names the one before it (`down_revision`), so they form a chain.

```bash
alembic revision --autogenerate -m "rename salary"     # compare the models with the database, write a draft
alembic upgrade head                                   # run what is missing
```

In the model you rename a column. The table has 50,000 rows.

```python
class Job(Base):
    __tablename__ = "jobs"
    id: Mapped[int] = mapped_column(primary_key=True)
    salary_min: Mapped[int | None]          # was: salary
```

### task
What does `--autogenerate` write into `upgrade()`?

### choices
1. A rename: `op.alter_column("jobs", "salary", new_column_name="salary_min")`
2. `op.add_column` for `salary_min` and `op.drop_column` for `salary`
3. Nothing, because the types are the same
4. It stops and asks whether you renamed the column

### why
Alembic compares two states, and it can't know how you got from one to the other. It sees a column that is new and a column that is gone. Run as it is, this migration **deletes 50,000 salaries**.

So a generated migration is a **draft**: always read it. Here you write the `alter_column` yourself. (Django's `makemigrations` does ask: "Was job.salary renamed to job.salary_min?")

With several servers running during the release, even a true rename breaks the old version. The safe way takes two releases: add the new column and write both, copy the old values, switch the reads, and drop the old column later.

### interview
Autogenerate compares the models with the database, so a rename looks like one new column and one dropped column, and the data would be lost. I treat the generated file as a draft and read it every time. For a live system I also split a rename into expand and contract: add, copy, switch, and drop in a later release.
