---
id: comprehensions
title: Comprehensions and generator expressions
order: 3
minutes: 13
interviewWeight: 3
topics: [python, list comprehension, dict comprehension, set comprehension, generator expression]
---

## step list-dict-set
title: List, dict and set comprehensions
kind: code
lang: python
check: lib
minutes: 5

### concept
Where JS chains `filter` and `map`, Python writes one **comprehension**:

```python
# JS: users.filter(u => u.active).map(u => u.email)
emails = [u["email"] for u in users if u["active"]]
```

Read it as: *the email, for each user, if the user is active*. The same shape makes other collections:

- **dict**: `{u["id"]: u for u in users}` (index by id);
- **set**: `{u["email"].split("@")[1] for u in users}` (unique domains);
- a ternary goes **before** the `for`: `["big" if n > 9 else "small" for n in nums]`; a filter goes **after**.

Comprehensions are faster than a loop with `append` and easier to read. When one gets long (two `for`s and conditions), a normal loop is clearer.

### interview
A comprehension builds a list, dict or set in one expression: the value, then for, then an optional if to filter. It replaces filter and map chains and is faster than appending in a loop. I switch back to a plain loop when it needs more than one condition or nested loops, for readability.

### task
`users` is a list of dicts like `{"id": 7, "email": "a@x.com", "active": True, "plan": "pro"}`. Write each with **one comprehension**:

1. `active_emails(users)`: the emails of active users, in order.
2. `by_id(users)`: a dict of id → user.
3. `domains(users)`: the **set** of email domains (the part after `@`).
4. `plan_labels(users)`: a list with `"PRO"` for a `"pro"` user and `"free"` for everyone else.

### hints
1. Each function body is a single return of a comprehension. Square brackets make a list, curly braces with key-colon-value make a dict, curly braces with one value make a set.
2. Splitting the email on the at sign gives two parts; the domain is the second one.
3. In plan_labels every user gives a label, so the condition is a conditional expression placed before the for, not a filter at the end.

## step generator-expressions
title: Generator expressions, sum, any and all
kind: code
lang: python
check: lib
minutes: 5

### concept
Write a comprehension with **round brackets** and you get a **generator expression**: it makes the values **one at a time**, when asked, instead of building a list in memory.

```python
total = sum(o["amount"] for o in orders if o["paid"])   # no list is built
```

When a generator is the only argument, the call's brackets are enough: `sum(x for x in xs)`.

- `sum`, `min`, `max`, `any`, `all`, `"".join` all take one;
- **`any`** stops at the first true value and **`all`** at the first false one (short-circuit), so with a generator, the rest are never even computed;
- a generator can be used **once**; looping over it again gives nothing.

### interview
A generator expression looks like a list comprehension with parentheses, but it is lazy: it yields one value at a time, so memory stays constant. I pass them straight into sum, any, all or join. any and all short-circuit, so with a generator they stop computing as soon as the answer is known.

### task
`orders` is a list of dicts like `{"id": 1, "amount": 250, "paid": True, "days_late": 0}`. Use generator expressions, **not lists**:

1. `total_paid(orders)`: the sum of `amount` over paid orders.
2. `has_overdue(orders)`: `True` if any **unpaid** order has `days_late` over 30. It must stop looking at orders once it finds one.
3. `all_positive(orders)`: `True` if every amount is greater than zero.

### hints
1. Pass a generator expression with an if filter straight into sum.
2. The built-in any short-circuits; give it a generator of true-or-false values, not a list, so it can stop early.
3. Square brackets inside any or all build the whole list first; round brackets don't.

## step nested
title: Two fors in one comprehension
kind: predict
minutes: 3
answer: 0

### concept
A comprehension can have several `for`s. They run in the **same order as nested loops** written top to bottom:

```python
pairs = [(x, y) for x in "ab" for y in "12"]
# same as:
# for x in "ab":
#     for y in "12":
#         pairs.append((x, y))
# [('a', '1'), ('a', '2'), ('b', '1'), ('b', '2')]
```

Flattening a list of lists is the common use: `[item for row in grid for item in row]`.

### interview
Several fors in one comprehension nest left to right, exactly like loops written top to bottom, so flattening is "item for row in grid for item in row". Past two loops I write them out as normal loops.

### task
What does this print?

```python
grid = [[1, 2], [3], [4, 5]]
flat = [n * 10 for row in grid for n in row if n % 2]
print(flat)
```

### choices
1. `[10, 30, 50]`
2. `[20, 40]`
3. `[10, 20, 30, 40, 50]`
4. `[[10], [30], [50]]`

### why
The loops nest: each row, then each `n` in it, keeping odd numbers (`n % 2` is 1, which is truthy). Odd numbers are 1, 3 and 5, times ten: `[10, 30, 50]`, one flat list.
