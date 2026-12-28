---
id: classes
title: Classes and dataclasses
order: 6
minutes: 15
interviewWeight: 3
topics: [python, classes, oop, dunder methods, __repr__, __eq__, property, dataclasses, frozen]
---

## step dunder-methods
title: __init__, __repr__, __eq__ and @property
kind: code
lang: python
check: lib
minutes: 6

### concept
A Python class next to a JS one:

```python
class Money:
    def __init__(self, cents, currency="USD"):   # constructor
        self.cents = cents                        # self is like this, but always written
        self.currency = currency

    def __repr__(self):                           # how it prints in logs and the REPL
        return f"Money({self.cents}, {self.currency!r})"
```

- Every method takes **`self`** first, written out; attributes are set on `self`.
- **Dunder** ("double underscore") methods hook into the language: `__repr__` (the debug text, used by `print` of a list and by `repr()`), `__eq__` (`==`), `__add__` (`+`), `__len__` (`len()`), `__lt__` (`<`, so `sorted` works).
- Without `__eq__`, `==` compares **identity**, like `is`. When you define `__eq__`, return `NotImplemented` for other types, so Python can try the other side and then fall back to `False`.
- **`@property`** makes a method read like an attribute: `price.dollars`, not `price.dollars()`. Useful for computed values.
- No `private`: a leading underscore (`self._cache`) means "internal, please don't touch".

### interview
In a Python class, every method takes self explicitly, and __init__ is the initialiser. Dunder methods plug a class into the language: __repr__ for a debug representation, __eq__ for equality, __add__ for plus, __lt__ for sorting. Without __eq__, double equals falls back to identity. @property exposes a computed value as an attribute.

### task
Finish `class Money`:

1. `Money(1250)` keeps `cents` and `currency` (default `"USD"`).
2. `repr(Money(1250, "EUR"))` is `Money(1250, 'EUR')`.
3. `==` is `True` when cents **and** currency are equal; comparing with a non-Money returns `NotImplemented` (so `Money(1) == 1` is just `False`).
4. `a + b` returns a new `Money`; adding two different currencies raises `ValueError`.
5. `dollars` is a **property**: `Money(1250).dollars` is `12.5`.

### hints
1. repr can use an f-string with the conversion flag that adds quotes around the currency.
2. In the equality method, first check with isinstance whether the other value is a Money; if not, return the special NotImplemented value.
3. The property decorator goes on a method that takes only self and returns the cents divided by one hundred.

## step dataclasses
title: Dataclasses, default_factory and frozen
kind: code
lang: python
check: lib
minutes: 6

### concept
For classes that mostly hold data, **`@dataclass`** writes `__init__`, `__repr__` and `__eq__` for you from the type-annotated fields:

```python
from dataclasses import dataclass, field

@dataclass
class Job:
    title: str
    salary: int = 0
    tags: list[str] = field(default_factory=list)   # a fresh list per object
```

- A mutable default must use **`field(default_factory=list)`**. `tags: list = []` is refused with a `ValueError`: the same shared-default trap as in functions.
- **`@dataclass(frozen=True)`** makes objects read-only (setting a field raises `FrozenInstanceError`) and hashable, so they can be dict keys or set items. To "change" one, `dataclasses.replace(obj, field=new)` returns a copy.
- **`__post_init__(self)`** runs after the generated `__init__`: the place to validate or normalise fields.
- `@dataclass(order=True)` adds `<`, `>` and friends, comparing fields in order as a tuple.

Dataclasses are like TypeScript interfaces with a constructor. They don't **check** types at run time; pydantic does that (FastAPI uses it).

### interview
A dataclass generates __init__, __repr__ and __eq__ from annotated fields, so data classes take a few lines. Mutable defaults need field with default_factory, otherwise all instances would share one list. frozen=True makes instances immutable and hashable, and I validate in __post_init__. Dataclasses don't validate types at run time; for that I use pydantic.

### task
1. A dataclass `Job` with fields `title: str`, `company: str`, `tags: list[str]` (default: a new empty list per job) and `remote: bool = False`.
2. A **frozen** dataclass `Salary` with `amount: int` and `currency: str = "INR"`. In `__post_init__`, raise `ValueError` when `amount` is negative.
3. `raise_salary(salary, percent)` returns a **new** `Salary` with the amount increased by `percent` percent, rounded down to an int, using `dataclasses.replace`.

### hints
1. Import dataclass and field from the dataclasses module. The tags field needs a default factory, not a default value.
2. Pass frozen as true to the decorator for Salary. Its post-init method takes only self and raises when the amount is below zero.
3. replace takes the object and the field to change as a keyword argument. Floor division by one hundred keeps the amount an int.

## step class-attribute
title: Class attributes are shared
kind: predict
minutes: 3
answer: 2

### concept
Anything assigned in the class body (outside methods) is a **class attribute**: one value, shared by every instance. Reading `self.items` finds it when the instance has no `items` of its own. So a list in the class body is shared, the same trap again.

Assigning `self.x = ...` in a method creates an **instance** attribute that hides the class one for that object only.

### interview
Variables in the class body are class attributes shared by all instances; attributes set on self in __init__ belong to each instance. A mutable class attribute like a list is shared state, so per-object lists go in __init__.

### task
What does this print?

```python
class Cart:
    items = []
    count = 0

    def add(self, item):
        self.items.append(item)
        self.count += 1

a, b = Cart(), Cart()
a.add("pen")
b.add("ink")
print(len(a.items), a.count, Cart.count)
```

### choices
1. `1 1 2`
2. `1 1 0`
3. `2 1 0`
4. `2 2 2`

### why
`self.items.append` changes the one list in the class, so both carts see two items. `self.count += 1` reads the class's 0 and then **assigns** to `self.count`, which creates an attribute on that instance: `a.count` is 1, and `Cart.count` stays 0.
