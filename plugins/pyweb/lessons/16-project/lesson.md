---
id: project
title: "Project: a job tracker API in FastAPI"
order: 16
minutes: 50
interviewWeight: 3
topics: [fastapi, project, sqlalchemy, jwt, pytest, rest api]
project: true
---

## concept
You build the API behind a small job tracker, in the layout most FastAPI projects use:

```text
main.py            makes the app and includes the routers
db.py              engine, Base, the session dependency
models.py          SQLAlchemy models: what is stored
schemas.py         Pydantic models: what comes in and goes out
auth.py            sign-up, login, the current user
routers/jobs.py    the routes of one resource
tests/             the tests
```

Three steps, each on top of the one before: the jobs, then real accounts, then the tests. `db.py` and `models.py` are given in every step.

When you talk about it in an interview, say what it is: an exercise with SQLite in memory, not a system that ran in production. What you can claim is that you know the pieces and why they are there.

## step routers-and-data
title: The jobs router
kind: code
lang: python
check: lib
minutes: 18

### concept
An `APIRouter` is an Express Router: routes that the app includes, with a shared prefix and tags.

```python
# routers/books.py
router = APIRouter(prefix="/books", tags=["books"])

@router.get("")                     # /books, without a slash at the end
def list_books(...): ...

# main.py
app = FastAPI(title="Library")
app.include_router(books.router)
```

Keep **two kinds of models**: SQLAlchemy for the table, Pydantic for the outside. It looks like writing things twice, and it is what lets you add a column without showing it to the world.

A page of a list needs two queries: one for the rows, and one for the total.

```python
mine = select(Book).where(Book.owner_id == user.id)
total = session.scalar(select(func.count()).select_from(mine.subquery()))
items = session.scalars(mine.order_by(Book.id.desc()).limit(limit).offset(offset)).all()
```

For now `auth.py` (given) trusts a header, `X-User-Id`. In the next step you replace it with real tokens, and the router won't change at all. That is what the dependency is for.

### interview
I split a FastAPI project by resource: a router per resource, SQLAlchemy models for storage and separate Pydantic schemas for input and output. Routes get the session and the current user as dependencies, so they don't know where either comes from. Every query starts from the current user's rows, which makes other people's data a 404 without extra checks.

### task
Finish `schemas.py`, `routers/jobs.py` and `main.py`. A `Job` has `title`, `company`, `status` (`saved`, `applied`, `interview`, `offer` or `rejected`), `salary` and `note`.

- `POST /jobs`: **201** with the job. `title` and `company` are required, 1 to 120 characters without spaces at the ends. `status` is `saved` by default, `salary` is optional and 0 or more. Unknown fields are a 422;
- `GET /jobs`: `{"total": n, "items": [...]}`, newest first, with `?status=`, `limit` (1 to 100, default 20) and `offset`;
- `GET`, `PATCH` and `DELETE /jobs/{id}`: the PATCH changes only what was sent, and the DELETE is a **204**. `null` for a title, company or status is a 422;
- everyone sees and changes only their own jobs. Somebody else's is a **404**;
- the answers have `id`, `title`, `company`, `status` and `salary`. The `note` and the owner stay inside, but `note` can be written.

### hints
1. Begin with the schemas: one for what comes in, one for a partial change, one for what goes out, and one for the page.
2. Three routes need "my job with this id, or a 404". Write it once, as a function or a dependency.
3. In the PATCH, set only the attributes the client sent, then commit.
4. Include the router in main.py, or every path stays a 404.

## step accounts
title: Real accounts
kind: code
lang: python
check: lib
minutes: 16

### concept
Now `auth.py` gets real. The jobs router asks for `CurrentUser` and doesn't notice the change.

Two details that reviewers look for:

- **Sign-up is a race** too: check the constraint, not only a query before it.
- **Emails** are compared without case. Store them in one form, or `Asha@…` and `asha@…` become two accounts.

`passwords.py` (given) has `hash_password` and `verify_password`, and `config.py` has `SECRET`.

### interview
Sign-up stores a salted password hash and relies on a unique constraint for the email, with the integrity error turned into a 409. Login returns a short-lived signed token, with the user's id as the subject rather than the email, because the email can change. Every protected route depends on the current user, and the dependency loads the user from the database, so a deleted account loses access at once.

### task
Finish `auth.py`. Its router is already included:

- `POST /signup` with `{"email", "password"}`: **201** with `{"id", "email"}` and nothing else. The email is stored in lower case. A password below 8 characters is a 422, and an email that is taken (in any case) is a **409**;
- `POST /token` with the OAuth2 form (`username` is the email, in any case): a bearer token with the user's **id** as `sub` and an `exp` **30 minutes** from now. Otherwise a **401** with `WWW-Authenticate: Bearer`;
- `get_current_user` reads the token and loads the user. Anything wrong is a **401**, also a user who no longer exists.

### hints
1. The subject of a token has to be a text. Turn the id into one when you sign, and back when you read it.
2. Turning a strange subject into a number can fail. That is a 401 as well, not a 500.
3. For the sign-up, commit inside a try and roll back when the constraint refuses.
4. A validator on the input model can bring the email into one form, before anything else sees it. The login form needs the same treatment.

## step tests
title: Tests that would catch a mistake
kind: code
lang: python
check: lib
minutes: 16

### concept
Each test needs an **empty database**. In FastAPI that is one override: the same models, another engine.

```python
@pytest.fixture
def client():
    engine = make_engine()                          # a new in-memory database
    Base.metadata.create_all(engine)

    def session():
        with Session(engine) as s:
            yield s

    app.dependency_overrides[get_session] = session
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
```

Then write small helpers for what every test needs, such as "a signed-in client". Tests that read like the sentence they prove are the ones people keep.

Test **behaviour through HTTP**, not the functions behind it. Such tests survive a refactoring, and they include the validation, the status codes and the response models.

### interview
My API tests go through the test client against a fresh in-memory or containerized database for each test, which I swap in with a dependency override. I cover the contract: status codes, validation, and above all that one user can't touch another user's data. SQLite is fast for this, but it isn't PostgreSQL, so anything that depends on locking, JSON or case rules I also run against the real thing in CI.

### task
The finished API is given. Write `tests/test_api.py`, so that these mistakes can't get in unnoticed:

- a user can read, change or delete somebody else's job, or sees it in the list;
- a PATCH wipes the fields that weren't sent;
- the filter by status does nothing, or `total` counts only the page;
- a wrong password gets a token;
- the routes work without a token.

Each test starts with an empty database: your tests must also pass when they run **twice** in a row.

### hints
1. Start with the fixture from the example, and a helper that signs a user up, logs in and returns the headers.
2. Most of these mistakes need two users, and the one about the total needs more jobs than one page holds.
3. For somebody else's job, try all three methods, and then look at it again as its owner.
4. For the PATCH, create a job with a salary, change only its status, and check that the salary is still there.
