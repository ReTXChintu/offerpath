---
id: typing
title: Type hints
order: 10
minutes: 13
interviewWeight: 2
topics: [python, type hints, typing, mypy, typeddict, protocol, generics, optional]
---

## step hints-and-typeddict
title: Hints, X | None and TypedDict
kind: code
lang: python
check: lib
minutes: 6

### concept
Type hints are like TypeScript types written into Python: `def f(name: str, tags: list[str]) -> bool:`. Two big differences:

- Python **ignores them at run time**. They are for tools: **mypy** or **pyright** check them (like `tsc --noEmit`), editors use them, and libraries like FastAPI and pydantic read them to validate input.
- They use the real classes: `list[int]`, `dict[str, float]`, `tuple[int, str]`, `set[str]`, with no imports since 3.9.

Common shapes:

- **`X | None`** (or the older `Optional[X]`): "an X or None", like `X | null`. A function that may find nothing returns `Job | None`.
- **`TypedDict`**: the type of a dict with known keys, like a TS object type. `NotRequired[...]` marks an optional key.
- `Any` turns checking off (like `any`); `object` accepts anything but lets you do nothing with it (like `unknown`).
- `Callable[[int], str]` is a function type; `Literal["asc", "desc"]` a set of exact values.

### interview
Type hints are checked by tools like mypy or pyright, not at run time, though frameworks like FastAPI and pydantic read them to validate data. I use built-in generics like list of int, X | None for optional values, and TypedDict to type dicts with known keys, similar to TypeScript object types.

### task
1. A `TypedDict` called `JobDict` with keys `title: str`, `salary: int` and an **optional** key `remote: bool`.
2. `find_job(jobs: list[JobDict], title: str) -> JobDict | None`: the first job with that title (ignoring upper and lower case), or `None`.
3. `average_salary(jobs: list[JobDict]) -> float | None`: the average salary, or `None` for an empty list.
4. `remote_titles(jobs: list[JobDict]) -> list[str]`: the titles of jobs with `remote` set to `True` (a job without the key is not remote).

Write the hints exactly as shown: the checks read them.

### hints
1. Import TypedDict and NotRequired from typing; the class lists its keys with their types, and the optional one is wrapped in NotRequired.
2. Compare titles after lower-casing both. A loop that returns the first match and returns None after the loop is fine.
3. For remote_titles, the dict get method with a default of False handles jobs without the key.

## step protocols-and-generics
title: Protocols and generics
kind: code
lang: python
check: lib
minutes: 6

### concept
**`Protocol`** is structural typing, like a TS interface: any class with the right methods or attributes fits, **without inheriting** from it ("duck typing", checked).

```python
from typing import Protocol, runtime_checkable

@runtime_checkable
class Closeable(Protocol):
    def close(self) -> None: ...
```

With `@runtime_checkable`, `isinstance(obj, Closeable)` checks that the method is there (only its presence, not its types).

**Generics** keep the link between input and output types. Since Python 3.12 the type parameter goes in square brackets after the name:

```python
def first[T](items: list[T]) -> T | None: ...
class Box[T]:
    def __init__(self, value: T) -> None:
        self.value = value
```

`first([1, 2])` is then known to be `int | None`. (Older code writes `T = TypeVar("T")` and `class Box(Generic[T])`.)

### interview
A Protocol describes a shape structurally, like a TypeScript interface: any class with matching methods satisfies it without inheriting, and runtime_checkable allows isinstance checks of method presence. Generics keep the relationship between types; since Python 3.12 I write the type parameter in brackets after the function or class name.

### task
1. A runtime-checkable protocol `Closeable` with one method `close(self) -> None`.
2. `close_all(resources: list[Closeable]) -> int`: calls `close()` on each item that **is** `Closeable` (others are skipped) and returns how many were closed.
3. A generic function `first[T](items: list[T]) -> T | None`.
4. A generic class `Stack[T]` with `push(item: T) -> None`, `pop() -> T` (raises `IndexError` when empty) and `__len__`.

### hints
1. The protocol's method body can be just three dots. Don't forget the runtime_checkable decorator, or isinstance refuses the protocol.
2. In close_all, isinstance against the protocol tells you which items have a close method.
3. For the generics, write the type parameter in square brackets right after the function or class name. The stack can keep a list; popping an empty list already raises IndexError.
