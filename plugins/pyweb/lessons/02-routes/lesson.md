---
id: routes
title: Path operations and typed parameters
order: 2
minutes: 13
interviewWeight: 3
topics: [fastapi, path parameters, query parameters, rest api]
---

## step typed-params
title: Let the signature do the parsing
kind: code
lang: python
check: lib
minutes: 9

### concept
In Express you get strings and check them yourself. In NestJS you add pipes: `@Param('id', ParseIntPipe)`. FastAPI reads the **function's signature**: the type hints say where each value comes from, how to convert it and what to refuse.

```python
from typing import Annotated, Literal
from fastapi import FastAPI, HTTPException, Query

app = FastAPI()

@app.get("/books/{book_id}")
def get_book(book_id: int):                     # in the path: a path parameter
    if book_id not in BOOKS:
        raise HTTPException(status_code=404, detail="Book not found")
    return BOOKS[book_id]                       # a dict becomes JSON

@app.get("/books")
def list_books(
    sort: Literal["title", "year"] = "title",                 # not in the path: a query parameter
    limit: Annotated[int, Query(ge=1, le=50)] = 20,           # with rules
    author: str | None = None,                                # optional
):
    ...
```

- A value that can't be converted, or breaks a rule, is answered with **422** and a list of what is wrong, before your function runs.
- No default means required. `= None` with `str | None` means optional.
- `Annotated[type, Query(...)]` is the current style. Older code puts the marker in the default: `limit: int = Query(20, ge=1)`. You will meet both.
- The same hints produce the OpenAPI document and the page at `/docs`.

### interview
FastAPI derives parsing and validation from the function signature. A name that is in the path is a path parameter, other simple types are query parameters, and a Pydantic model is the body. Invalid input gets a 422 that lists every problem before my code runs, and the same hints generate the OpenAPI docs. In NestJS I would need a pipe or a DTO class for each of those.

### task
This was translated from Express line by line: it reads the query by hand, so `?limit=abc` is a 500 and `?limit=-5` gives a wrong page. Use typed parameters instead:

- `GET /jobs/{job_id}`: the job, or **404** with the detail `Job not found`. `/jobs/abc` is a 422.
- `GET /jobs` takes `status` (only `open`, `applied` or `closed`; optional), `limit` (1 to 50, default 20) and `offset` (0 or more, default 0). It returns `{"total": n, "items": [...]}`, where `total` counts all matches before the page is cut.

### hints
1. Give each function real parameters with type hints, and delete the Request parameter and the conversions.
2. For status, a Literal of the three words refuses anything else, and its default makes it optional.
3. The limits on the numbers belong in a Query marker inside Annotated. The default stays on the parameter itself.
4. For a missing job, raise an HTTPException. Returning a tuple with a status code is Flask's way: FastAPI would send it as a list with a 200.

## step route-order
title: Which route answers?
kind: predict
lang: python
answer: 2
minutes: 3

### concept
Like Express, FastAPI tries routes in the order they were declared, and the first path that matches wins.

```python
@app.get("/jobs/{job_id}")
def get_job(job_id: int):
    return {"id": job_id}

@app.get("/jobs/latest")
def latest_job():
    return {"id": 42, "title": "Backend developer"}
```

### task
What does `GET /jobs/latest` answer?

### choices
1. 200 with `{"id": 42, "title": "Backend developer"}`
2. 404, because `latest` is not a number
3. 422, because `latest` can't be turned into an `int`
4. 500, because converting `latest` to an `int` raises an error

### why
`/jobs/{job_id}` was declared first and its path matches: a path parameter matches any text without a slash. Only then is `latest` converted to an `int`, and that fails with a 422. FastAPI doesn't go back to try the next route.

Declare fixed paths before the ones with a parameter. (A converter in the path itself, `/jobs/{job_id:int}`, makes the match fail instead, so the next route is tried. It is rarely used.)

### interview
Routes are matched in the order they are declared, so a fixed path like jobs/latest has to come before jobs/{job_id}. The type hint is only applied after the match, which is why the wrong order shows up as a 422 and not as a 404.
