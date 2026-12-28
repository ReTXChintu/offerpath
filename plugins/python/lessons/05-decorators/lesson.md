---
id: decorators
title: Decorators
order: 5
minutes: 17
interviewWeight: 3
topics: [python, decorators, functools, wraps, retry, memoize, lru_cache, higher-order functions]
---

## step timed
title: A timing decorator with functools.wraps
kind: code
lang: python
check: lib
minutes: 6

### concept
A **decorator** is a function that takes a function and returns a new one, usually a wrapper that adds something before and after the call. The `@` line is only short for reassigning:

```python
@timed
def report(): ...
# is the same as:
report = timed(report)
```

The usual shape:

```python
import functools

def logged(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        print("calling", fn.__name__)
        return fn(*args, **kwargs)
    return wrapper
```

- `*args, **kwargs` let the wrapper accept **any** arguments and pass them on.
- **Return** the result of `fn(...)`, or every decorated function returns `None`.
- **`functools.wraps(fn)`** copies `__name__`, `__doc__` and other details onto the wrapper and sets `wrapper.__wrapped__`. Without it, every decorated function is called "wrapper" in logs, tracebacks and docs.
- A function is an object, so the wrapper can carry attributes: `wrapper.calls = 0`.

For timing use `time.perf_counter()`: a clock made for measuring short durations.

### interview
A decorator is a function that takes a function and returns a replacement, usually a wrapper that accepts *args and **kwargs, does something around the call and returns the result. I always use functools.wraps so the wrapper keeps the original name, docstring and a __wrapped__ link. The at sign is just shorthand for reassigning the name to the decorated function.

### task
Write the decorator `timed(fn)`. The function it returns:

- calls `fn` with the same arguments and returns its result;
- counts its calls in an attribute `calls` (0 before the first call);
- stores how long the last call took, in **milliseconds**, in `last_ms`, **even when `fn` raises** (the error must still reach the caller);
- keeps `fn`'s `__name__` and `__doc__`.

### hints
1. Inside timed, define a wrapper that takes any positional and keyword arguments, and return that wrapper at the end. Set its counter attribute to zero before you return it.
2. Read the perf counter before the call, and set the duration in a finally block, so it happens when the function raises too. Seconds times a thousand are milliseconds.
3. The wraps decorator from functools, applied to the wrapper, copies the name and docstring.

## step retry
title: A decorator with arguments: retry
kind: code
lang: python
check: lib
minutes: 6

### concept
`@retry(times=3)` has brackets: `retry(times=3)` is **called first**, and what it returns is the real decorator. So a decorator with arguments is **three** functions deep:

```python
def retry(times):              # takes the settings
    def decorate(fn):          # takes the function
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):   # replaces the function
            ...
        return wrapper
    return decorate
```

A retry loop tries the call; on an error it **may** try again. Two rules make it safe:

- retry only errors that can pass (a timeout, a connection error), never a bug like `TypeError`; so take a tuple of exception types and catch only those;
- after the last attempt, **re-raise** the last error with a bare `raise` so the caller sees the real problem and its traceback.

(Real code also waits between attempts, with exponential backoff. The checks here don't wait.)

### interview
A decorator with arguments is a factory: the outer function takes the settings and returns the actual decorator, which returns the wrapper. For retry I catch only the transient exception types I was given, try up to N times, and re-raise the last error so the caller gets the real traceback. In production I add exponential backoff with jitter between attempts.

### task
Write `retry(times, on=(Exception,))`:

- the decorated function is called up to `times` times in total;
- if it raises an error that is an instance of one of the types in `on`, try again; if it succeeds, return its result at once;
- an error **not** in `on` is raised at once, with no retry;
- if every attempt fails, raise the **last** error;
- keep the function's name.

### hints
1. Three levels: retry takes the settings and returns a decorator; the decorator takes the function and returns the wrapper.
2. Loop over the attempts; return from inside the try when the call works. In the except clause, give the tuple of types so other errors are not caught at all.
3. On the last attempt, a bare raise inside the except re-raises the error you just caught.

## step memoize
title: Memoize, and functools.cache
kind: code
lang: python
check: lib
minutes: 5

### concept
**Memoizing** means remembering a function's results by its arguments, so the same call is never computed twice. It works for **pure** functions (same input, same output, no side effects).

A dict is the cache, and the arguments are the key. `args` is a tuple, and tuples of hashable values (numbers, strings, tuples) can be dict keys. A list argument can't, because lists are not hashable.

The standard library has it built in: **`@functools.cache`** (no size limit) and **`@functools.lru_cache(maxsize=128)`** (drops the least recently used results). Know both for interviews, and write your own once to understand them.

### interview
Memoization caches a pure function's results keyed by its arguments. In Python the args tuple works as a dict key as long as every argument is hashable. In real code I use functools.cache, or lru_cache with a maxsize to bound memory; it turns a naive recursive Fibonacci from exponential to linear time.

### task
Write the decorator `memoize(fn)` for functions with positional arguments only:

- the first call with some arguments calls `fn` and keeps the result; later calls with the same arguments return it **without** calling `fn`;
- the wrapper has an attribute `cache`: the dict of arguments tuple → result;
- keep the function's name.

The checks decorate a recursive `fib`. With your cache, `fib(80)` must be instant.

### hints
1. Make the dict in memoize, outside the wrapper, so it lives as long as the decorated function. Attach the same dict to the wrapper as its cache attribute.
2. The tuple of positional arguments is the key. Look it up first; only call the function when the key is missing.
