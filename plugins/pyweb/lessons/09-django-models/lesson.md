---
id: django-models
title: Django projects, models and migrations
order: 9
minutes: 25
interviewWeight: 3
topics: [django, django models, django migrations, orm]
---

## concept
FastAPI gives you routing and validation, and you choose the rest. Django is the opposite: ORM, migrations, admin, forms, login, sessions and security come in the box and know each other. Closer to Rails or Laravel than to Nest.

A **project** holds the settings. An **app** is a folder with one part of the domain, roughly a Nest module:

```text
config/            the project: settings.py, urls.py, wsgi.py, asgi.py
jobs/              an app
  models.py        the tables
  migrations/      their history, committed to git
  views.py         request in, response out
  urls.py          which path goes to which view
  admin.py         screens for your colleagues
manage.py          the command line: runserver, makemigrations, migrate, shell, test
```

In these lessons the project `config` exists and has Django's default settings, the app `jobs` is installed, and the database is SQLite in memory. You write the files of the app. When a step has several files, each starts after a line `# ==== file: … ====`.

## step model-rules
title: A model that guards its data
kind: code
lang: python
check: lib
minutes: 11

### concept
Django's ORM is **active record**: the class is the table, an object is a row, and the object saves itself (`book.save()`), as in Sequelize or TypeORM's `BaseEntity`. Queries start at the **manager**, `Book.objects`.

```python
from django.db import models

class BookQuerySet(models.QuerySet):
    def in_print(self):                                    # Book.objects.in_print().filter(...)
        return self.filter(out_of_print=False)

class Book(models.Model):                                  # id is added for you
    class Format(models.TextChoices):
        PAPER = "paper", "Paperback"
        EBOOK = "ebook", "E-book"

    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    format = models.CharField(max_length=10, choices=Format, default=Format.PAPER)
    price = models.PositiveIntegerField(null=True, blank=True)
    added_at = models.DateTimeField(auto_now_add=True)

    objects = BookQuerySet.as_manager()

    class Meta:
        ordering = ["title"]
        constraints = [
            models.UniqueConstraint(fields=["author", "title"], name="one_title_per_author"),
            models.CheckConstraint(condition=models.Q(price__gt=0), name="price_above_zero"),
        ]

    def __str__(self):
        return self.title
```

- `null=True` is about the **column**, `blank=True` about **forms**. Text columns use `""` and not null.
- `choices` and `max_length` are checked by forms and serializers, **not by `save()`**. Only constraints hold for every writer.
- `related_name` names the way back: `author.books.all()`.

### interview
A Django model is an active record: the class describes the table and its objects save themselves. Field options such as choices are only validated in forms and serializers, so for rules that must always hold I add unique and check constraints, which the database enforces. Queries I use often go into a custom queryset, so they can be chained and have one definition.

### task
`Job` has only loose fields. Make the model enforce its rules:

- `status` has the choices `open` (shown as "Open"), `applied` ("Applied") and `closed` ("Closed"), and the default `open`;
- deleting a company deletes its jobs, and `company.jobs` is the way back;
- the **database** refuses a second job with the same title at the same company, and a `salary_max` below `salary_min` (both may be empty);
- without an explicit order, the newest job (highest `id`) comes first;
- `Job.objects.still_open()` returns the jobs that are `open`, and can be chained;
- `str(job)` is `"Backend developer at Acme"`.

### hints
1. Start from the example: the nested class for the choices, and Meta for the order and the constraints.
2. The check constraint compares two columns. An F expression stands for the other column's value.
3. When one of the two is empty, the comparison is unknown, and a check constraint lets unknown pass. So you need no extra condition.
4. A queryset class with your own method becomes the manager with its as_manager method.

## step data-migration
title: Move data in a migration
kind: code
lang: python
check: lib
minutes: 12

### concept
`makemigrations` compares your models with the **migration files** (not with the database) and writes the difference. `migrate` runs what the database hasn't seen. Each file is a list of operations, and its own dependencies.

Moving data is an operation too, and you write that one yourself:

```python
from django.db import migrations

def fill_slugs(apps, schema_editor):
    Book = apps.get_model("shop", "Book")          # the model as it was at this point in history
    for book in Book.objects.filter(slug="").iterator():
        book.slug = book.title.lower().replace(" ", "-")
        book.save(update_fields=["slug"])

def clear_slugs(apps, schema_editor):
    apps.get_model("shop", "Book").objects.update(slug="")

class Migration(migrations.Migration):
    dependencies = [("shop", "0007_book_slug")]
    operations = [migrations.RunPython(fill_slugs, clear_slugs)]
```

Use `apps.get_model`, never an import from `models.py`. Next year the class has other fields, and an old migration that imports it breaks for everyone who sets up a new database. (So does custom code: the historical model has no methods of yours.)

To replace a column safely you go in three steps: **add** the new one as optional, **fill** it, then **require** it and drop the old one. The same answer fits the question "how do you add a NOT NULL column to a big table?"

### interview
Migrations are generated from the difference between the models and the earlier migration files, and I commit and review them. To change a column with data in it, I go in three steps: add the new one as nullable, fill it in a data migration, then make it required and drop the old one. In RunPython I use the historical model from the app registry and never import the current class, and I give it a reverse function.

### task
The company was a text on each job (`company_name`). Migration 0002 added a `Company` table and an optional `job.company`, and 0004 makes it required and drops the text. Both are given. Write **0003**, which fills it:

- each different name becomes **one** company. `"Acme"` and `" Acme "` are the same company, stored without the spaces;
- every job points to its company;
- a job with an empty name gets the company `"Unknown"`;
- it can be **reversed**: `company_name` gets the company's name back.

### hints
1. Write two functions and give both to the operation. Each gets the app registry as its first argument.
2. There is a manager method that fetches a row and creates it only when it is missing. It returns a pair.
3. Strip the name first, and fall back to the other name when nothing is left.
4. For the way back, loop over the jobs with their company and copy the name into the text column.
