---
id: django-safety
title: Signals, security and tests
order: 13
minutes: 29
interviewWeight: 3
topics: [django signals, django security, sql injection, xss, csrf, django testing]
---

## step signals
title: The signal that didn't fire
kind: predict
lang: python
answer: 0
minutes: 4

### concept
A **signal** lets code react to an event elsewhere, like an `EventEmitter`. `post_save` is sent after a model is saved:

```python
@receiver(post_save, sender=Job)
def tell_followers(sender, instance, created, **kwargs):
    if instance.status == "closed":
        notify_followers(instance.pk)

# somewhere in a nightly command: 200 old jobs are open
Job.objects.filter(status="open", created_at__lt=last_year).update(status="closed")
```

### task
How many times is `notify_followers` called?

### choices
1. Never
2. Once, for the whole update
3. 200 times, once for each job
4. 400 times: before and after each save

### why
`update()` is one SQL statement. No model object is loaded or saved, so no signal is sent. The same goes for `bulk_create`, `bulk_update`, raw SQL, and everybody who writes to the table without Django. (A queryset's `delete()` does send `post_delete`, because Django has to look for dependent rows.)

That is one of three reasons to be careful with signals:

1. they **don't always fire**, as here;
2. they are **invisible**: reading `job.save()` tells you nothing about the mail that goes out;
3. they run **inside the caller's transaction** and in the same request. An exception in a receiver breaks the save, and a slow one slows it.

They are right when you react to something in code you **don't own**, such as `user_logged_in`, or a third-party app's model. For your own models, a function `close_job(job)` that saves and notifies is easier to read, to test and to find.

### interview
Signals are synchronous, run in the caller's transaction, and don't fire for queryset updates, bulk creates or raw SQL, so business rules in them get skipped silently. I use them to hook into code I don't own, and for my own models I prefer an explicit service function that saves and does the follow-up, because you can see it at the call site.

## step untrusted-input
title: Three holes that Django had closed
kind: code
lang: python
check: lib
minutes: 11

### concept
Django is safe by default against the usual attacks. Holes appear where somebody steps **around** the default:

| Attack | The default | How people step around it |
|---|---|---|
| SQL injection | the ORM sends values apart from the SQL | `raw()`, `extra()` or `cursor.execute()` with an f-string |
| XSS | templates escape every `{{ value }}` | `mark_safe`, `|safe` |
| CSRF | the middleware checks every POST | `@csrf_exempt` |
| Open redirect | none: you have to check | `redirect(request.GET["next"])` |
| Clickjacking | `X-Frame-Options: DENY` | |
| Stolen session cookie | `HttpOnly` | `SESSION_COOKIE_SECURE = False`, the default |

The right way, when you do need raw SQL or HTML built in Python:

```python
Book.objects.raw("SELECT * FROM shop_book WHERE title = %s", [title])     # no quotes around %s

from django.utils.html import format_html
format_html('<b class="{}">{}</b>', css_class, title)                     # escapes each value, and is safe as a whole

from django.utils.http import url_has_allowed_host_and_scheme
url_has_allowed_host_and_scheme(url, allowed_hosts={request.get_host()})
```

`python manage.py check --deploy` lists the settings that are fine on your laptop and wrong in production: `DEBUG = True`, a short `SECRET_KEY`, no HTTPS redirect, no HSTS, cookies without `Secure`.

### interview
Django protects against SQL injection, XSS, CSRF and clickjacking by default, so in a review I look for the places that opt out: raw SQL built with string formatting, mark_safe, csrf_exempt, and redirects to a URL from the query. Before a release I run check with the deploy flag, which finds DEBUG, missing HTTPS settings and insecure cookies.

### task
Close the three holes in `jobs/views.py`, without losing what the code does:

- `find_jobs(owner_id, text)`: the user's text gets into the SQL. Still return only this owner's jobs whose title contains the text (in any case), by id;
- `job_link(job)`: builds a link with the title in the text **and** in an attribute. It must show the title exactly as it was typed, and still be usable in a template without being escaped twice;
- `after_login(request)`: redirects to `next`, but only within this site. Anything else, or no `next`, goes to `/`.

### hints
1. The first function needs no SQL at all. A filter of the ORM does the same.
2. For the link, use the helper that fills in a pattern and escapes each value. Quotes need escaping too, because of the attribute.
3. An address that starts with two slashes has no scheme and still leads to another site. So don't check for a leading slash yourself: Django has a function for it.

## step django-tests
title: Write the tests for a view
kind: code
lang: python
check: lib
minutes: 12

### concept
Django's `TestCase` wraps each test in a **transaction that is rolled back**, so tests can't see each other's rows and stay fast:

```python
from django.test import TestCase
from django.urls import reverse

class BookListTests(TestCase):
    @classmethod
    def setUpTestData(cls):                          # once for the class
        cls.asha = User.objects.create_user("asha")
        cls.book = Book.objects.create(title="Dune", owner=cls.asha)

    def test_list_shows_my_books(self):
        self.client.force_login(self.asha)           # no password, no form
        res = self.client.get(reverse("shop:list"))
        self.assertEqual(res.json(), {"books": ["Dune"]})

    def test_list_is_cheap(self):
        self.client.force_login(self.asha)
        with self.assertNumQueries(3):               # the session, the user, the books
            self.client.get(reverse("shop:list"))
```

- `assertRedirects`, `assertContains` and `assertFormError` are there for pages.
- `captureOnCommitCallbacks(execute=True)` runs `on_commit` hooks, which a rolled-back test would never reach.
- Code that needs real commits uses `TransactionTestCase`. It is slower, because it empties the tables.
- Many teams use `pytest-django` instead: the same database handling with plain functions and fixtures.

### interview
I test views with Django's test client and TestCase, which rolls back after each test. The cases I never skip are the ones about other people's data: another user's row must be a 404 and stay unchanged. For lists I pin the number of queries with assertNumQueries, so an N+1 problem fails in CI instead of showing up in production.

### task
`jobs/views.py` is given: a list of your applications, and a way to withdraw one. Write the tests in `jobs/tests.py`:

- the list shows only the signed-in user's applications, with the job and the company;
- a visitor without a login is redirected, for both views;
- withdrawing sets the status to `withdrawn`;
- withdrawing somebody else's application is a 404 and changes nothing;
- the list's number of queries doesn't grow with its length.

The checks run your tests on the given code, and then on copies with a mistake in them.

### hints
1. Create two users, and at least two applications for the first one and one for the second. Most of the mistakes only show with two users.
2. After a POST, read the row from the database again before you look at its status.
3. For the last point, pin the number of queries. With several applications in the list, one query too many per row makes the test fail.
