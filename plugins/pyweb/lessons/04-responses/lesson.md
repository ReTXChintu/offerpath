---
id: responses
title: Responses, errors and middleware
order: 4
minutes: 27
interviewWeight: 3
topics: [fastapi, response model, exception handlers, fastapi middleware, cors]
---

## step response-model
title: Say what goes out
kind: code
lang: python
check: lib
minutes: 7

### concept
The function's **return type** is the output side of the contract. FastAPI validates what you return against it, **drops every field it doesn't name**, turns dates into ISO text and puts the shape in the OpenAPI document. Nest has `ClassSerializerInterceptor` and `@Exclude()` for this. There you list what to hide. Here you list what to show, which is the safer default.

```python
class BookOut(BaseModel):
    id: int
    title: str

@app.get("/books/{book_id}", response_model=BookOut)     # when you return another type (a row, a dict)
def get_book(book_id: int) -> Any:
    return BOOKS[book_id]                                # purchase_price stays inside

@app.get("/books")
def list_books() -> list[BookOut]:                       # or simply the return type
    ...
```

`response_model` wins when both are given. Use it when the function really returns something else, so that the type checker stays happy.

If your return value **doesn't fit** the model, the client gets a 500 and the log gets a `ResponseValidationError`: that is your bug, not the client's.

A model that reads attributes, for an ORM object or a dataclass, is set up with `model_config = ConfigDict(from_attributes=True)`. FastAPI does this by itself for response models.

### interview
I give every endpoint a response model that is separate from the database model. FastAPI filters the output through it, so a new column such as a password hash can't leak by accident: I list what goes out instead of remembering what to hide. It also documents the response and catches my own mistakes as a 500 instead of sending a broken shape.

### task
All three routes send the whole user, with `password_hash` and `is_banned`. Write `UserOut` with `id`, `email`, `name` and `created_at`, and use it for all three: one user, the list, and the answer to `POST /users`.

Don't change what the functions return.

### hints
1. Declare a model with the four public fields. The time field's type is a datetime.
2. Each route's decorator can name the response model. For the list, it is a list of that model.
3. Nothing has to be copied or deleted by hand: the filter does it.

## step error-shape
title: One shape for every error
kind: code
lang: python
check: lib
minutes: 11

### concept
Nest has exception filters, Express has the error middleware with four arguments. FastAPI has **exception handlers**, one per exception class:

```python
class OutOfStock(Exception):
    def __init__(self, title: str):
        self.title = title

@app.exception_handler(OutOfStock)
def out_of_stock(request: Request, exc: OutOfStock):
    return JSONResponse(status_code=409, content={"message": f"{exc.title} is sold out"})
```

So services raise **domain errors** that know nothing about HTTP, and one place translates them.

Three built-in cases have their own default shape, and each can be replaced the same way:

| Exception | When | Default |
|---|---|---|
| `RequestValidationError` | bad input | 422 `{"detail": [{"loc": ["body", "title"], "msg": …}]}` |
| `starlette.exceptions.HTTPException` | `raise HTTPException`, and **also** an unknown path (404) or method (405) | `{"detail": …}` |
| `Exception` | anything else | 500, plain text |

`fastapi.HTTPException` is a **subclass** of Starlette's. Register the handler for Starlette's class, or the router's own 404 and 405 keep the old shape.

### interview
Services raise domain exceptions and exception handlers turn them into one error format, so route code has no try and except. I register handlers for validation errors, for Starlette's HTTPException, which also covers the router's own 404 and 405, and for plain Exception. That last one logs the details and sends the client nothing but a generic message.

### task
Make every error look like `{"error": {"code": "…", "message": "…"}}`:

- `JobNotFound` from the service: **404**, code `job_not_found`, message `Job 9 was not found`;
- `JobClosed`: **409**, code `job_closed`, message `Job 2 is closed`;
- bad input: **422**, code `validation_failed`, and a third key `fields`: the names of the wrong fields, sorted (`["email"]`, `["job_id"]`);
- any other HTTP error, also an unknown path or a wrong method: its own status, code `http_error`, and its detail as the message;
- a crash: **500**, code `internal_error`, and a message that gives nothing away.

Don't change the routes or `service.py`.

### hints
1. Five handlers, and each returns a JSON response. A small helper that builds the body keeps them short.
2. For the 404 of an unknown path, the handler has to be registered for Starlette's exception class, not FastAPI's.
3. The validation error has a method that lists the problems. Each has a location, and its last part is the field's name.
4. A handler for the base exception class catches the crash. Put the real error in your log, not in the answer.

## step request-id
title: A request id in every log line
kind: code
lang: python
check: lib
minutes: 9

### concept
Middleware wraps every request, like `app.use` in Express. It gets the request and a function that runs the rest:

```python
@app.middleware("http")
async def timing(request: Request, call_next):
    started = time.perf_counter()
    response = await call_next(request)          # Express: next(), but you get the response back
    response.headers["X-Took"] = f"{time.perf_counter() - started:.3f}"
    return response
```

- The **last** one added is the **outermost**: it sees the request first and the response last. In Express the first one added runs first.
- CORS is ready-made: `app.add_middleware(CORSMiddleware, allow_origins=[...], allow_credentials=True)`. With credentials, name the origins. A `*` is refused by browsers.
- Use a **dependency** when only some routes need it, or when it needs parsed parameters. Use middleware for what concerns every request.

To reach the id from deep inside a service, without passing it along, Node has `AsyncLocalStorage`. Python has **`contextvars`**:

```python
from contextvars import ContextVar

current_user: ContextVar[str] = ContextVar("current_user", default="-")

current_user.set("asha")      # only for this request: each request has its own context
current_user.get()
```

A plain global would be shared by all requests that are in flight. FastAPI also copies the context into the thread that runs a `def` route.

### interview
I put a request id in middleware: take the caller's id or make one, store it in a context variable, and return it in a header. Context variables are Python's AsyncLocalStorage, so every log line inside that request can include the id without passing it around. A module-level global would mix up the ids of requests that run at the same time.

### task
Finish the middleware:

- take the id from the request's `X-Request-ID` header, or make a new one (a UUID) when there is none;
- store it so that `log()` in `tracing.py` writes it in front of each line, also when several requests run at once;
- return the same id in the response's `X-Request-ID` header.

`tracing.py` is given below your code and may be changed too.

### hints
1. Three things happen in order: find the id, remember it, call the rest. Then the header goes on the response.
2. The starter remembers the id in a module-level variable. Two requests at the same time overwrite each other's value.
3. Make it a context variable: set it in the middleware, and read it in the log function.
