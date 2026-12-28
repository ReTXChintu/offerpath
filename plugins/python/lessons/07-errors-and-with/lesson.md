---
id: errors-and-with
title: Exceptions and context managers
order: 7
minutes: 19
interviewWeight: 3
topics: [python, exceptions, try except, raise from, custom exceptions, context managers, with, contextlib]
---

## step custom-exceptions
title: Custom exceptions and raise … from
kind: code
lang: python
check: lib
minutes: 6

### concept
`try`/`except` is `try`/`catch`, with types:

```python
try:
    age = int(text)
except ValueError as err:          # only this type (or its subclasses)
    ...
except (KeyError, IndexError):     # several types
    ...
```

- Catch **specific** types. A bare `except:` (or `except BaseException`) also catches `KeyboardInterrupt` and `SystemExit`, so Ctrl+C stops working.
- **Custom exceptions** are classes: `class AppError(Exception): pass`, and more specific ones subclass it. Callers can catch `AppError` for all of them, or one subclass. Extra data goes in attributes set in `__init__` (call `super().__init__(message)` so `str(err)` still works).
- **`raise NewError(...) from err`** wraps a low-level error in your own one and keeps the original as `__cause__`; the traceback shows both ("The above exception was the direct cause of…"). It's like `new Error(msg, { cause })` in JS.
- A bare `raise` inside `except` re-raises the current error unchanged.

### interview
I catch specific exception types, never a bare except, because that also swallows KeyboardInterrupt and SystemExit. An app gets a small hierarchy, a base AppError and subclasses like NotFound, so callers can catch broadly or precisely. When I translate a low-level error into a domain error I use raise from, which keeps the original as __cause__ in the traceback.

### task
1. Make `class AppError(Exception)`, `class NotFound(AppError)` and `class InvalidField(AppError)`. `InvalidField(field, message)` keeps both as attributes `field` and `message`, and `str(err)` is `"<field>: <message>"`, e.g. `"age: must be a whole number"`.
2. `parse_age(text)`: returns the int in `text` (spaces around it allowed). When `int()` fails, raise `InvalidField("age", "must be a whole number")` **from** the `ValueError`. An age under 0 or over 150 raises `InvalidField("age", "must be between 0 and 150")`.
3. `find_user(users, user_id)`: `users` is a dict of id → name. A missing id raises `NotFound` with the message `"user 42 not found"` (not a `KeyError`).

### hints
1. The base class subclasses Exception and needs no body; the other two subclass the base. InvalidField's initialiser stores both values, then passes the combined text to the parent's initialiser.
2. In parse_age, catch only ValueError around the conversion, and raise your own error with the from keyword followed by the caught error.
3. In find_user, either check membership first, or catch KeyError and raise NotFound from it.

## step order
title: try, except, else, finally
kind: predict
minutes: 3
answer: 1

### concept
A full `try` statement has four parts:

- `try`: the code that may fail;
- `except`: runs only if it failed with a matching type;
- **`else`**: runs only if the `try` **did not** fail. Put the code that should run "on success" here, not inside `try`, so its own errors aren't caught by mistake;
- **`finally`**: runs **always**, last, even after a `return` or an uncaught error. Cleanup goes here.

### interview
The else block of a try runs only when no exception happened, which keeps the try block minimal so I don't catch errors from the success path. finally always runs, even after a return, so it's for cleanup like closing files or releasing locks, though a with statement is usually cleaner.

### task
What does this print?

```python
def load(text):
    try:
        n = int(text)
    except ValueError:
        print("bad", end=" ")
        return -1
    else:
        print("ok", end=" ")
        return n
    finally:
        print("done", end=" ")

print(load("7"), load("x"))
```

### choices
1. `ok 7 bad -1 done done`
2. `ok done bad done 7 -1`
3. `ok done 7 bad done -1`
4. `ok bad done 7 -1`

### why
Both `load` calls run before `print` prints its own line. `load("7")` prints `ok`, and `finally` prints `done` on the way out of the `return`. `load("x")` prints `bad`, then `done`. Then `print` shows the two results: `7 -1`.

## step transaction
title: A context manager class
kind: code
lang: python
check: lib
minutes: 5

### concept
`with` guarantees cleanup, like `try`/`finally`, in one line:

```python
with open("data.csv") as f:     # f is closed after the block, error or not
    rows = f.read()
```

Any object with two methods works with `with`:

- `__enter__(self)` runs at the start; what it **returns** is bound by `as`;
- `__exit__(self, exc_type, exc, tb)` runs at the end, **always**. If the block raised, the three arguments describe the error (else they are all `None`). Return `False` (or nothing) to let the error go on; return `True` to **swallow** it, which you rarely want.

Typical uses: files, locks, database transactions (commit on success, roll back on error), timing, temporary settings.

### interview
A context manager implements __enter__ and __exit__, and the with statement guarantees __exit__ runs, so resources are released even on errors. __exit__ gets the exception details and returns a falsy value to let the exception propagate. Database transactions are the classic case: commit on success, roll back on failure.

### task
Write `class Transaction` for a tiny in-memory "database" (a dict):

- `with Transaction(db) as tx:` gives `tx`, the Transaction itself, with a method `tx.set(key, value)` that writes into `db` at once;
- when the block ends **without** an error, the changes stay, and `tx.committed` is `True`;
- when the block **raises**, `db` is put back exactly as it was before the `with` (keys added are removed, changed values restored), `tx.committed` is `False`, and the error still reaches the caller.

### hints
1. In enter, keep a copy of the dict as it was, set committed to false and return self.
2. In exit, the error type argument tells you whether the block failed. To restore, clear the dict and update it from your copy, so other code holding the same dict sees the change.
3. Return False from exit so the error isn't swallowed.

## step contextmanager
title: "@contextmanager: a with block from a generator"
kind: code
lang: python
check: lib
minutes: 5

### concept
Writing a class for every context manager is long. **`contextlib.contextmanager`** turns a generator function with **one `yield`** into one:

```python
from contextlib import contextmanager

@contextmanager
def opened(path):
    f = open(path)          # this part is __enter__
    try:
        yield f             # the with block runs here; f is what `as` gets
    finally:
        f.close()           # this part is __exit__, error or not
```

If the block raises, the error is **raised at the `yield`**. So the `try`/`finally` around `yield` is what makes cleanup run on errors too. Forgetting it is the common bug.

### interview
contextlib.contextmanager turns a generator with a single yield into a context manager: code before the yield is the setup, the yielded value is what "as" binds, and code after it is the teardown. An exception in the with block is re-raised at the yield, so I wrap the yield in try/finally to make sure cleanup runs.

### task
Write `temp_settings(settings, **changes)` with `@contextmanager`:

- inside the `with`, `settings` (a dict) has the `changes` applied; it yields `settings`;
- afterwards (also when the block raises) every changed key is back to its old value, and keys that **didn't exist** before are removed again;
- other keys are not touched.

### hints
1. Before changing anything, remember each changed key's old value, and which keys were missing.
2. Apply the changes, then yield inside a try block; put the restoring in the finally part.
3. When restoring, delete the keys that were missing, and set the others back to their old values.
