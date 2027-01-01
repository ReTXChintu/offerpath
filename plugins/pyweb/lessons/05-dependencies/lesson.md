---
id: dependencies
title: Dependencies with Depends
order: 5
minutes: 20
interviewWeight: 3
topics: [fastapi, dependency injection, fastapi testing, pytest]
---

## concept
Nest has a container: classes are registered in a module, built once and injected into constructors. FastAPI has no container. A dependency is **a function**, and a parameter asks for its result:

```python
def get_page(limit: int = 20, offset: int = 0) -> tuple[int, int]:
    return limit, offset                       # its own parameters are read from the request too

PageDep = Annotated[tuple[int, int], Depends(get_page)]

@app.get("/books")
def list_books(page: PageDep): ...
```

| | NestJS | FastAPI |
|---|---|---|
| what is injected | an instance of a class | whatever the function returns or yields |
| how long it lives | the whole app, by default | **one request**, by default |
| used twice in one request | the same instance | the same value: the function runs once per request |
| guards | `@UseGuards()` | a dependency that raises |
| replaced in a test | `overrideProvider()` | `app.dependency_overrides` |

`Depends(f, scope="lifespan")` makes one value for the whole process, such as a connection pool or an HTTP client.

## step session-per-request
title: One session per request, always closed
kind: code
lang: python
check: lib
minutes: 10

### concept
A dependency can **yield** instead of return. What comes before the `yield` runs before the route, what comes after it is the clean-up:

```python
def get_cart():
    cart = Cart.open()
    try:
        yield cart            # the route runs here
    finally:
        cart.release()        # also when the route raised
```

If the route raises, the exception comes out of the `yield` line. You may catch it to undo something, but then **raise it again**: a dependency that swallows it hides the error from the exception handlers.

**When does the clean-up run?** By default (`scope="request"`) after the response has been **sent**, because a streaming response may still read from the session. That is fine for closing. It is wrong for a commit: if the commit fails then, the client already has its 201. `Depends(get_cart, scope="function")` runs the clean-up when the function returns, before the response goes out.

### interview
I give each request its own database session with a dependency that yields: commit when the route returns, roll back when it raises, and close in a finally. Two details matter. After a rollback I re-raise, so the error still reaches the exception handler. And by default the code after the yield runs when the response has already been sent, so a commit there needs the function scope, or a failed commit looks like a success to the client.

### task
`get_session` opens a session and never closes it, and nothing is ever committed. Finish it:

- the route returned: **commit**, then close;
- the route raised anything, also an `HTTPException`: **roll back**, close, and the client still gets the same error as before;
- the commit itself fails: the client gets a **500**, not a 201.

Don't change the routes.

### hints
1. Put the yield inside a try. The commit goes after the yield, the rollback in an except branch, and the close in a finally.
2. HTTPException is an exception like any other, so a broad except catches it too. Don't forget to raise again after the rollback.
3. A failed commit only reaches the client when the clean-up runs before the response is sent. That is the scope of the dependency, set where it is declared.

## step overrides
title: Replace a dependency in a test
kind: code
lang: python
check: lib
minutes: 10

### concept
In Nest you build a testing module and call `overrideProvider`. In FastAPI the app has a dict, from the original function to its replacement:

```python
from fastapi.testclient import TestClient
from main import app, get_rates

client = TestClient(app)

@pytest.fixture(autouse=True)
def clean():
    yield
    app.dependency_overrides.clear()        # the app is shared by all tests

def test_price_in_euro():
    app.dependency_overrides[get_rates] = lambda: {"EUR": 2.0}
    res = client.get("/price?currency=EUR")
    assert res.json() == {"price": 20.0}
```

Everything is real except what you replaced: routing, validation, the JSON. No patching of import paths, because the route never imported the thing itself.

This is the reason to inject the **clock**, the **mailer** and the **HTTP client**: whatever you can't control in a test.

### interview
I test FastAPI through its test client, so routing and validation are part of the test, and I replace only what I can't control, such as the clock, the mailer or an outside API, with dependency overrides. Because the key is the function itself, there is no patching by import path. I clear the overrides after each test, since the app object is shared.

### task
`main.py` (given) sends a reminder for an interview. Write the tests in `test_reminders.py`:

- an interview within the next 24 hours: the answer is a `200` with `{"sent": true}`, and one mail went to the candidate's address;
- an interview later than that: `{"sent": false}`, and no mail;
- exactly 24 hours still counts as within;
- an unknown interview is a 404, and no mail.

Replace `get_now` and `get_mailer`, so no test depends on today's date or sends a real mail. The checks run your tests on the given code, and then on copies with a mistake in them.

### hints
1. Look at main.py for the two functions and what they return. Your fake mailer needs the same method, and a list that remembers the calls.
2. A fixture can set both overrides, give the test the fake mailer, and clear the overrides afterwards.
3. The interview's time is fixed in the given code, so choose "now" for each test: an hour before it, two days before it, and exactly 24 hours before it.
4. Check the address and not only the number of mails. One of the mistakes sends the mail to the wrong person.
