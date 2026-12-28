# Python interview questions

Short model answers. Say them in your own words. Each one is something you practised in the lessons.

### 1. What are the main differences between Python and JavaScript?
Python uses indentation for blocks and has one "nothing" value, `None`, instead of `null` and `undefined`. A missing dict key or variable raises an error instead of giving `undefined`. Empty collections are falsy. `/` always gives a float and `//` is floor division, and ints never overflow. Async code needs an event loop started with `asyncio.run`, and coroutines are lazy, unlike promises. Python is strongly typed at run time: `"1" + 1` raises a `TypeError` instead of coercing.

### 2. What is the difference between `==` and `is`?
`==` compares values and calls `__eq__`. `is` checks identity: whether both names point to the same object. I use `is` only for singletons like `None`, `True` and `False`. Comparing numbers or strings with `is` can seem to work for small values and then fail.

### 3. Which values are falsy in Python?
`None`, `False`, `0`, `0.0`, the empty string and empty collections: `[]`, `{}`, `set()`, `()`. So `if not items:` checks for an empty list. A class can decide with `__bool__` or `__len__`.

### 4. List, tuple, set and dict: when do you use each?
A list is an ordered, changeable sequence. A tuple is an immutable sequence, used for fixed records and as dict keys. A set holds unique hashable items with O(1) membership tests. A dict maps hashable keys to values, keeps insertion order, and has O(1) lookups.

### 5. What is a list comprehension, and when do you not use one?
An expression that builds a list from an iterable, with an optional filter: the value, then `for`, then `if`. Dict and set comprehensions work the same way. They are faster and clearer than a loop with `append`. I avoid them when they need several loops and conditions, or when the loop exists for its side effects.

### 6. What is a generator, and why use one?
A function with `yield` returns a lazy iterator: each `next` runs it until the next `yield` and keeps its state in between. Generators use constant memory, can be endless, and chain into pipelines like streams. A generator expression is the lazy version of a list comprehension. A generator can be consumed only once.

### 7. Explain the mutable default argument problem.
Default values are evaluated once, when the `def` runs, not on each call. A default list or dict is shared by every call that uses it, so changes leak between calls. The fix is a `None` default and creating the list inside the function. Dataclasses refuse mutable defaults and ask for `field(default_factory=list)`.

### 8. What are `*args` and `**kwargs`?
`*args` collects extra positional arguments into a tuple and `**kwargs` extra keyword arguments into a dict. At a call site, `*` and `**` unpack a list or dict into arguments. Parameters after `*args` or a bare `*` are keyword-only. Decorators use `*args, **kwargs` to pass any arguments through.

### 9. What is a closure, and what does `nonlocal` do?
A closure is an inner function that remembers variables from the function that made it. Assigning to a name inside a function makes it local, so to rebind the outer variable you declare it `nonlocal` (or `global` for module level). Closures bind late: lambdas made in a loop all see the loop variable's final value unless you capture it with a default argument.

### 10. What is a decorator? Why `functools.wraps`?
A function that takes a function and returns a replacement, usually a wrapper that runs code around the call; `@decorator` is short for reassigning the name. A decorator with arguments is a factory that returns the decorator. `functools.wraps` copies the original's name, docstring and `__wrapped__` onto the wrapper, so logs, tracebacks and tools still see the real function.

### 11. How would you cache a function's results?
`functools.cache`, or `functools.lru_cache(maxsize=N)` to bound memory, for pure functions with hashable arguments. By hand, a dict keyed by the argument tuple, kept in a closure. For data that changes, a cache with a time to live, or Redis when several processes share it.

### 12. What are dunder methods? Name a few.
Special methods Python calls for language features: `__init__` to initialise, `__repr__` for the debug text, `__eq__` and `__hash__` for equality and use as dict keys, `__lt__` for sorting, `__len__`, `__iter__`, `__getitem__`, `__enter__` and `__exit__` for `with`, `__add__` for `+`. Returning `NotImplemented` from a comparison lets Python try the other operand.

### 13. What does `@dataclass` give you, and what about pydantic?
A dataclass writes `__init__`, `__repr__` and `__eq__` from annotated fields, with options for `frozen` (immutable and hashable), `order` and `slots`. It doesn't validate types at run time. Pydantic models do: they parse and validate input and give clear errors, which is why FastAPI uses them for request bodies.

### 14. How do exceptions work in Python? What is `raise … from`?
`try`, `except` with specific types, `else` when nothing was raised, and `finally` always. I define a small hierarchy of app exceptions so callers can catch broadly or precisely. `raise NewError(...) from err` wraps a low-level error and keeps it as `__cause__` in the traceback. A bare `except:` is a bug: it also catches `KeyboardInterrupt` and `SystemExit`.

### 15. What is a context manager?
An object with `__enter__` and `__exit__`, used with `with`, which guarantees the cleanup runs, error or not: files, locks, transactions. `__exit__` gets the exception and returns a falsy value to let it propagate. `contextlib.contextmanager` makes one from a generator with a single `yield`, with the cleanup in a `finally` around the `yield`.

### 16. What is the GIL? Threads, processes or asyncio?
The global interpreter lock lets only one thread run Python bytecode at a time in CPython, so threads don't speed up CPU-bound Python code, but they do help I/O, which releases the lock. For CPU-bound work I use multiprocessing or a process pool; for many concurrent I/O calls, asyncio. Python 3.13 and later also ship an optional free-threaded build without the GIL.

### 17. How does asyncio compare to promises in JavaScript?
Both run on a single-threaded event loop with `async` and `await`. In Python the loop is started with `asyncio.run`, coroutines are lazy until awaited or wrapped in a task, `asyncio.gather` is `Promise.all` (with `return_exceptions=True` it is like `allSettled`), `wait_for` and `asyncio.timeout` add timeouts, a `Semaphore` limits concurrency, and `TaskGroup` cancels the other tasks when one fails. A blocking call freezes the loop, so I use async libraries or `asyncio.to_thread`.

### 18. Why use type hints if Python ignores them?
Tools read them: mypy or pyright catch bugs before run time, editors autocomplete, and frameworks like FastAPI and pydantic use them to validate and document APIs. I write `X | None` for optional values, `TypedDict` for dict shapes, `Protocol` for structural interfaces, and generics with type parameters to keep input and output types linked.

### 19. How do you test Python code with pytest?
Test files and functions start with `test_`, checks are plain `assert` statements that pytest rewrites to show both sides, `pytest.raises` checks errors, fixtures provide fresh setup by parameter name (with `yield` for teardown), `parametrize` runs one test over a table of inputs, and `monkeypatch`, `tmp_path` and `capsys` are built-in fixtures. A good suite fails when the code is broken, so I also think in mutants: which bug would my tests miss?

### 20. Why is FastAPI popular, and how does it work?
It builds an API from type hints: path and query parameters are converted and validated, the body is validated by a pydantic model with a 422 listing every error, and the same hints generate OpenAPI docs. Dependencies such as a database session or the current user are injected with `Depends` through the function's parameters, which also makes them easy to override in tests. It is async-first on top of Starlette, so it handles many concurrent I/O-bound requests.

### 21. How do you manage packages and environments in Python?
Each project gets its own virtual environment so dependencies don't clash: `python -m venv .venv`, or a tool that does it for you, like uv or Poetry. Dependencies are declared in `pyproject.toml` and pinned in a lock file for reproducible installs, the same role as `package.json` and the lock file in Node.
