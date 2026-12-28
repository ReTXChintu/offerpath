---
id: functions
title: Functions, arguments and closures
order: 4
minutes: 16
interviewWeight: 3
topics: [python, functions, args, kwargs, keyword-only arguments, default arguments, closures, nonlocal, lambda]
---

## step defaults-and-args
title: Defaults, *args, **kwargs and keyword-only
kind: code
lang: python
check: lib
minutes: 6

### concept
**The mutable default trap.** A default value is made **once**, when the `def` line runs, not on every call:

```python
def add_tag(tag, tags=[]):   # one list, shared by every call!
    tags.append(tag)
    return tags

add_tag("a")   # ['a']
add_tag("b")   # ['a', 'b']  <- surprise
```

The fix is the `None` idiom: `tags=None`, then `if tags is None: tags = []` inside.

**Flexible arguments:**

- `*args` collects extra **positional** arguments into a tuple (like `...rest` in JS);
- `**kwargs` collects extra **keyword** arguments into a dict;
- arguments after `*args` (or after a bare `*`) are **keyword-only**: callers must write the name, `f(x, secure=False)`, which makes calls readable;
- at the call site, `*xs` spreads a list into positional arguments and `**d` a dict into keyword arguments.

Order in a signature: positional, `*args`, keyword-only, `**kwargs`.

### interview
Default values are evaluated once, at definition time, so a mutable default like a list is shared between calls; I default to None and create the list inside. *args collects extra positional arguments as a tuple and **kwargs extra keyword arguments as a dict. Parameters after a star are keyword-only, which I use for flags so calls stay readable.

### task
1. Fix `add_tag(tag, tags=...)` so each call without `tags` starts with a fresh list, while a list that **is** passed is still appended to and returned.
2. Write `make_url(base, *parts, secure=True, **query)`:
   - joins `base` and the parts with `/`: `make_url("api.dev", "users", 42)` is `"https://api.dev/users/42"` (parts can be numbers);
   - `secure` is **keyword-only**; `secure=False` gives `http://`;
   - each `**query` item is added as `?key=value`, joined with `&`, in the order given: `make_url("api.dev", "jobs", page=2, q="python")` ends with `/jobs?page=2&q=python`.

### hints
1. For add_tag, the default should be a value that can't be changed, and the function makes a new list when it sees it.
2. The parts arrive as a tuple; turn each into a string before joining them with a slash.
3. The query arrives as a dict that keeps the order of the call; build key equals value pieces from its items and join them with an ampersand.

## step closures
title: Closures, nonlocal and lambdas
kind: code
lang: python
check: lib
minutes: 6

### concept
A **closure** is a function that remembers variables from the function that made it, as in JS.

One difference: in Python, **assigning** to a name inside a function makes it **local** to that function. To change an outer function's variable from an inner one, declare it **`nonlocal`**:

```python
def make_counter():
    count = 0
    def increment():
        nonlocal count        # without this: UnboundLocalError
        count += 1
        return count
    return increment
```

(Changing a list or dict in place, like `items.append(x)`, needs no `nonlocal`: that is not assigning the name.)

**Lambdas** are one-expression functions: `lambda job: job["salary"]`. Their main use is a **key** function: `sorted(jobs, key=lambda j: (-j["salary"], j["title"]))` sorts by salary high to low, then by title. Sorting by a tuple compares the first items, then the next ones on a tie. `sorted` returns a new list; `list.sort()` sorts in place and returns `None`.

### interview
A closure keeps access to the variables of the scope where it was defined. In Python, assigning to a name makes it local, so to rebind an outer variable I declare it nonlocal; mutating a list doesn't need that. Lambdas are single-expression functions, and I mostly use them as sort keys, often returning a tuple to sort by several fields.

### task
1. `make_limiter(max_calls)` returns a function `allow()` that returns `True` for the first `max_calls` calls and `False` after that. Two limiters must not share their counts.
2. `rank_jobs(jobs)` returns a **new** list of the jobs sorted by `salary` **high to low**, and by `title` A to Z when salaries are equal. Use `sorted` with a `key` lambda.

### hints
1. Keep a counter in make_limiter and change it from the inner function; that inner function needs to declare the counter as not local.
2. For the sort key, a lambda can return a tuple. To sort numbers high to low inside that tuple, negate them.

## step late-binding
title: Closures in a loop
kind: predict
minutes: 3
answer: 3

### concept
A closure remembers the **variable**, not its value at the time. Python's `for` loop has **one** variable that changes on each pass (unlike `let` in a JS `for` loop, which gets a fresh binding each time). So functions made in a loop all see its **last** value, once the loop is done.

The fix is to capture the value now, with a default argument (`lambda i=i: i`) or `functools.partial`.

### interview
Closures in Python bind late: they look up the variable when they are called, not when they are made. Lambdas created in a loop all see the loop variable's final value. I capture the current value with a default argument or functools.partial.

### task
What does this print?

```python
fns = [lambda: i * 10 for i in range(3)]
print([f() for f in fns])
```

### choices
1. `[0, 10, 20]`
2. `[0, 0, 0]`
3. `[10, 20, 30]`
4. `[20, 20, 20]`

### why
All three lambdas look up `i` when they are **called**. By then the comprehension's loop is finished and `i` is 2, so each returns 20. Write `lambda i=i: i * 10` to capture each value.
