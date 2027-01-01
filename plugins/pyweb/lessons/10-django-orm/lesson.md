---
id: django-orm
title: The Django ORM under load
order: 10
minutes: 36
interviewWeight: 3
topics: [django orm, queryset, n+1 queries, transactions, select_related, prefetch_related]
---

## step lazy-querysets
title: How many queries?
kind: predict
lang: python
answer: 1
minutes: 5

### concept
A **QuerySet** is a description of a query, not its result. Building and chaining one sends nothing. The query runs when you **use** it: in a loop, with `len()`, `list()`, `bool()`, or by index. The rows are then kept inside that QuerySet object, so using the **same** object again is free. Chaining makes a **new** one, with nothing in it.

```python
jobs = Job.objects.filter(status="open")       # line 1
if jobs:                                       # line 2
    print(len(jobs), "open jobs")              # line 3
    for job in jobs:                           # line 4
        print(job.title)
    remote = jobs.filter(remote=True).count()  # line 5
```

### task
There are open jobs. How many queries does this send?

### choices
1. 1
2. 2
3. 4
4. 5

### why
- Line 1: none, it only describes the query.
- Line 2: **one**. `if` needs to know whether there are rows, so it loads **all** of them and keeps them.
- Lines 3 and 4: none. The rows are there.
- Line 5: **one**. `filter` makes a new QuerySet, and its `count()` is a `SELECT COUNT(*)`.

So when you only want to know whether there is one, use `.exists()`, and when you only want the number, use `.count()`: both let the database do it. But when you will loop over the rows anyway, `if jobs:` is right, and `exists()` would be one query more.

### interview
QuerySets are lazy: filtering and chaining only build the query, and it runs when I iterate, slice by index or ask for its length. The result is cached on that QuerySet object, while a further filter creates a new one and hits the database again. So I use exists or count when I don't need the rows, and the same evaluated QuerySet when I do.

## step related-rows
title: select_related or prefetch_related
kind: code
lang: python
check: lib
minutes: 11

### concept
The same N+1 problem as in every ORM, and two tools with names that interviewers love:

```python
Book.objects.select_related("author")          # to-one: a JOIN, one query
Author.objects.prefetch_related("books")       # to-many: a second query with IN (...), joined in Python
```

One trap: a prefetch fills `author.books.all()` and **only that**. `author.books.filter(...)` in the loop is a new query for each author, prefetched or not. Say what you want to prefetch instead:

```python
from django.db.models import Prefetch

Author.objects.prefetch_related(
    Prefetch("books", queryset=Book.objects.filter(in_print=True), to_attr="books_in_print")
)                                              # author.books_in_print is a plain list
```

Since Django 6.1 a QuerySet also has **fetch modes**: `.fetch_mode(models.FETCH_PEERS)` loads a missing relation for all rows at once on first use, and `FETCH_RAISE` turns a forgotten lazy load into an error. Most projects you will meet are on an older version, so know the two classics first.

### interview
select_related follows a foreign key with a join, so it's for single related objects. prefetch_related runs a second query and joins in Python, so it's for lists and many-to-many. A filter on a prefetched relation ignores the prefetch and queries again, so I use a Prefetch object with its own queryset. I guard it with assertNumQueries in a test.

### task
Two functions in `jobs/queries.py` give the right answer with too many queries. Keep their results the same:

- `job_list()`: **1** query;
- `company_overview()`: **2** queries, whatever the number of companies. It lists only the open jobs of each company.

### hints
1. A job has one company. Which of the two fits?
2. In the overview, adding a plain prefetch makes it worse by one query. Look at what the loop asks for.
3. Move the filter and the order into a Prefetch object's queryset, and give the result a name of its own. Then loop over that list.

## step f-and-q
title: Let the database do it
kind: code
lang: python
check: lib
minutes: 10

### concept
`filter(a=1, b=2)` means AND. For OR and NOT there are **Q** objects, and **F** stands for a column's value **in the database**:

```python
from django.db.models import Count, F, Q

Book.objects.filter(Q(title__icontains=text) | Q(author__name__icontains=text), in_print=True)
Book.objects.filter(~Q(format="ebook"))

Book.objects.filter(id=7).update(stock=F("stock") - 1)            # SET stock = stock - 1
Book.objects.annotate(cheaper_by=F("list_price") - F("price"))    # a computed column

Author.objects.annotate(
    books_total=Count("books"),
    books_new=Count("books", filter=Q(books__year=2026)),         # COUNT(*) FILTER (WHERE ...)
)
```

Double underscores go across a relation (`author__name`) or name an operator (`__icontains`, `__gte`, `__in`, `__isnull`).

`book.stock -= 1; book.save()` reads, computes in Python and writes back. Two requests that do it at once both read 5 and both write 4: a **lost update**. With `F` the database computes, one after the other. And `save()` writes **every** column, so it also undoes what someone else changed in between.

### interview
F expressions make the database compute from the current value, so an increment is a single atomic update instead of read, add, write, which loses updates under concurrency. Q objects combine conditions with or and not. With annotate and a filtered Count I get the numbers per group in one query, instead of counting in a loop.

### task
Write the three functions in `jobs/queries.py`:

- `count_view(job_id)` adds 1 to `views` with **one** UPDATE and no SELECT. No other column may be written;
- `search(text, min_salary=None)`: jobs that are **not** closed, where the title **or** the company's name contains the text (upper or lower case), and `salary` is at least `min_salary` when it is given. Ordered by title. One query;
- `company_stats()`: for each company, by name, a dict with `name`, `total` and `open` (numbers of jobs), also for companies without jobs. One query.

### hints
1. For the view counter, filter down to one row and call update on the queryset with an F expression.
2. For the search, combine two Q objects with the or operator. Exclude the closed jobs, and add the salary filter only when it isn't None.
3. For the numbers, annotate each company with two counts. The second has a filter of its own, a Q that goes through the relation.
4. The values method turns rows into dicts with the names you ask for, annotations included.

## step all-or-nothing
title: A transaction and its side effect
kind: code
lang: python
check: lib
minutes: 10

### concept
By default Django commits after **every** query. `transaction.atomic()` makes a block one unit: all of it, or nothing when an exception leaves the block.

```python
from django.db import IntegrityError, transaction

with transaction.atomic():
    book = Book.objects.select_for_update().get(pk=7)     # SELECT ... FOR UPDATE: others wait here
    book.stock = F("stock") - 1
    book.save(update_fields=["stock"])
    Order.objects.create(book=book)
    transaction.on_commit(lambda: send_receipt(order_id)) # runs after the commit, or never
```

- A mail sent **inside** the block goes out even when the block is rolled back later. `on_commit` waits for the real commit, also when your function runs inside somebody else's transaction.
- Catch a database error **outside** the `atomic` block, not inside it: PostgreSQL refuses every further query in a transaction that had an error.
- An `atomic` inside an `atomic` is a savepoint.
- `ATOMIC_REQUESTS = True` in the database settings wraps each request. Simple, but it holds a transaction open during slow calls to other services.

**SQLite ignores `select_for_update()`**: it locks the whole database for a write instead. The code is what you would write for PostgreSQL, and the checks can't show you two requests waiting for each other.

### interview
I wrap the steps that belong together in transaction.atomic, and lock the row I decide on with select_for_update, or do the decrement as a conditional update. Side effects such as mails or queued tasks go into transaction.on_commit, otherwise they happen even when the transaction rolls back. And I catch integrity errors around the atomic block, never inside it.

### task
An interview day has a number of free `slots`. Fix `book(day_id, email)` in `jobs/services.py`:

- it takes one slot and creates the `Booking`, **both or neither**;
- no free slot: raise `NoSlots`, and nothing changes;
- the same email twice on one day is refused by a constraint: raise `AlreadyBooked`, and the slot is **not** lost;
- two requests at once must not take the same slot: lock the day, or make the decrement conditional in the database;
- the mail goes out only after the **commit**, and never when the booking failed or an outer transaction was rolled back.

### hints
1. Put the read, the decision and both writes in one atomic block, and lock the row when you read it.
2. Catch the integrity error around the whole block. Then the rollback has already happened, and the slot is back.
3. Register the mail inside the block with the hook that waits for the commit.
