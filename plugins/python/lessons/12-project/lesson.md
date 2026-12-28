---
id: project
title: "Mini project: a FastAPI-shaped jobs API"
order: 12
minutes: 21
interviewWeight: 2
topics: [python, fastapi, rest api, validation, pydantic, dependency injection, dataclasses]
project: true
---

## concept
FastAPI is the most asked-about Python web framework in job posts next to Django. Its ideas are plain Python: **route functions** are normal functions, the **request body is validated** from type hints (by pydantic) and bad input becomes a `422` with every problem listed, errors are raised as **`HTTPException`**, and **dependencies** (a database session, the current user) are injected through the function's parameters with `Depends`.

You build a small jobs API in that shape, without a server: functions you can call and test directly. (FastAPI itself isn't installed here; the shape is the same, and so is what you will say about it in an interview.) Each step's starter has the earlier steps' parts done.

## step validate
title: Validate the request body
kind: code
lang: python
check: lib
minutes: 7

### concept
FastAPI checks a request body against a pydantic model before your code runs. If anything is wrong, the client gets **422 Unprocessable Entity** with **every** problem at once, each with the field and a message:

```json
{"detail": [{"field": "title", "message": "is required"},
            {"field": "salary", "message": "must be a whole number of 0 or more"}]}
```

Collecting all errors (instead of stopping at the first) is kinder to the client: one round trip shows everything to fix.

Two Python details matter here:

- `bool` is a subclass of `int`, so `isinstance(True, int)` is `True`. A validator that wants a number must refuse `True`/`False` explicitly.
- `isinstance(x, str)` and `.strip()` tell a real title from `"   "`.

### interview
FastAPI validates the body with pydantic from the type hints before the handler runs, and invalid input gets a 422 listing every error with its field. Collecting all errors at once saves the client round trips. One Python detail: bool is a subclass of int, so a strict validator has to reject booleans where it wants numbers.

### task
Finish `parse_job(data)`. It returns a `JobIn`, or raises `ValidationError(errors)` with **all** the problems, as `{"field": ..., "message": ...}` dicts, in this order:

1. `title`: required, a `str` that is not blank after stripping, at most 100 characters (strip it). Messages: `"is required"` (missing, not a str, or blank), `"must be at most 100 characters"`.
2. `company`: required, a non-blank `str` (stripped). Message: `"is required"`.
3. `salary`: optional (default `None`); when given, an `int` (not a `bool`) of 0 or more. Message: `"must be a whole number of 0 or more"`.
4. `tags`: optional (default empty list); a list of `str`. Message: `"must be a list of strings"`.
5. Any other key: an error for that key with `"is not allowed"`, keys in sorted order.

### hints
1. Start with an empty list of errors; check each field in turn and append a dict when it is wrong. Only at the end, raise if the list isn't empty.
2. For title and company, check the type first with isinstance, then strip and check for an empty string.
3. For salary, refuse a bool before checking for an int, because a bool is an int too. For tags, all over a generator of isinstance checks works.
4. The unknown keys are the dict's keys minus the allowed ones; a set difference, then sorted.

## step repo-and-routes
title: A repository and route functions
kind: code
lang: python
check: lib
minutes: 7

### concept
Keep storage behind a small **repository** class, so routes don't care whether jobs live in a dict, PostgreSQL or Mongo. Tests can then pass in a dict-backed one: the same idea as a mock database, without mocking.

Route functions take what they need **as parameters** (here, the repository) and return the **response body**; errors are raised as `HTTPException(status_code, detail)`, and the framework turns them into responses. In FastAPI:

```python
@app.get("/jobs/{job_id}")
def get_job(job_id: int, repo: JobRepo = Depends(get_repo)) -> Job:
    job = repo.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail=f"Job {job_id} not found")
    return job
```

### interview
I keep data access in a repository class and pass it into route handlers, so handlers stay thin and tests can use an in-memory repository instead of mocking. Handlers return the response body and raise HTTPException for errors like 404, and the framework turns those into responses.

### task
1. `JobRepo` keeps jobs in a dict:
   - `add(job_in)` stores a job and returns it as a **dict**: the `JobIn` fields (use `dataclasses.asdict`) plus `"id"`, counting 1, 2, 3… (an id is never reused, even after a delete);
   - `get(job_id)` returns the dict or `None`; `delete(job_id)` returns `True` if it removed one;
   - `list(tag=None)` returns all jobs in id order, or only those whose `tags` contain `tag`.
2. Route functions:
   - `create_job(body, repo)` validates `body` with `parse_job` (already done) and returns the added job;
   - `get_job(job_id, repo)` returns the job, or raises `HTTPException(404, "Job <id> not found")`;
   - `list_jobs(repo, tag=None)` returns `{"items": [...], "count": n}`;
   - `delete_job(job_id, repo)` returns `None`, or raises the same 404.

### hints
1. The repository keeps a dict and a next-id counter in its initialiser. add merges the dataclass as a dict with the new id.
2. The dict keeps insertion order, and ids only grow, so its values are already in id order. For the tag filter, check membership in each job's tags.
3. get_job and delete_job ask the repository and raise the HTTP error when there is nothing.

## step dependencies
title: Dependency injection by parameters
kind: code
lang: python
check: lib
minutes: 7

### concept
How does FastAPI know what to pass to `def get_job(job_id: int, repo: JobRepo = Depends(get_repo))`? It reads the function's **signature** with `inspect.signature`:

- a parameter whose default is a `Depends(dep)` gets `dep()`, called once per request (and cached for that request, so two parameters with the same dependency share one value);
- a name that is in the path (`{job_id}`) gets the path value, **converted** with its type hint: `"7"` becomes `7`, and `"abc"` is a 422;
- `body` gets the parsed JSON body;
- other names come from the query string, also converted; with no value, the default is used, and with no default it's a 422.

This is **dependency injection by function parameters**: no container, no decorators on the dependencies, and tests can call the function with their own repo, or override the dependency.

`inspect.signature(fn).parameters` is an ordered dict of `Parameter` objects with `.name`, `.default` (`inspect.Parameter.empty` when there is none) and `.annotation` (the hint; with `from __future__` or in 3.14 it may be a string, so `typing.get_type_hints(fn)` is safer).

### interview
FastAPI inspects each handler's signature: path parameters and query parameters are matched by name and converted using the type hints, the body is validated by its model, and parameters with a Depends default get the dependency's result, cached per request. That's dependency injection by function parameters, which also makes overriding dependencies in tests easy.

### task
`App` (done in the starter) registers routes with `@app.get(...)`, `@app.post(...)` and `@app.delete(...)` and turns errors into responses. Write the missing piece, `resolve_args(fn, path_params, query, body)`, which returns the **dict of keyword arguments** to call `fn` with:

- a parameter whose default is a `Depends`: call its `dependency` (once per call of `resolve_args`, shared by parameters with the same dependency);
- a name in `path_params`, else in `query`: convert the text with the parameter's type hint (`int`, `str`, or `int | None` meaning int); a failed conversion raises `HTTPException(422, "<name> must be int")`;
- a parameter named `body`: the `body` value;
- otherwise its default; with no default, raise `HTTPException(422, "<name> is required")`.

### hints
1. Get the hints with typing.get_type_hints and loop over the signature's parameters in order.
2. Check for a Depends default first with isinstance; keep a dict from dependency to value so each one is called once.
3. For the conversion, an optional int hint is a union: typing.get_args gives its members; pick the one that isn't NoneType. Call it on the text and catch ValueError.
4. The empty marker on inspect.Parameter tells you a parameter has no default.
