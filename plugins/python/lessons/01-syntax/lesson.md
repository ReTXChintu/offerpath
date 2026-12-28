---
id: syntax
title: Python syntax, side by side with JavaScript
order: 1
minutes: 12
interviewWeight: 2
topics: [python, python3, syntax, f-strings, truthiness]
---

## concept
You already know JavaScript well. Python has the same ideas (values, functions, objects, modules), with a different look and a few traps. This plugin runs **real Python 3.14** inside Offerpath (in WebAssembly, on your own computer), so every step is checked by Python itself.

## step side-by-side
title: The same program in JS and in Python
kind: read
minutes: 4

### concept
```js
// JavaScript
function label(user) {
  if (user.name === null || user.name === undefined) return 'Anonymous';
  const n = user.orders.length;
  return `${user.name} (${n} order${n === 1 ? '' : 's'})`;
}
```

```python
# Python
def label(user):
    if user["name"] is None:
        return "Anonymous"
    n = len(user["orders"])
    return f"{user['name']} ({n} order{'' if n == 1 else 's'})"
```

What changed:

- **Blocks are indentation**, not braces. A colon `:` opens a block, and the indented lines belong to it. Four spaces is the standard. Mixing tabs and spaces is an `IndentationError`.
- **`None`** is the only "nothing". There is no `undefined`: a missing dict key raises `KeyError` (use `d.get("key")` for `None` instead), and a missing variable raises `NameError`.
- **`is` vs `==`**: `==` compares values; `is` checks that both sides are **the same object**. Use `is` only for `None` (and `True`/`False`): `if x is None`.
- **Truthiness**: falsy values are `None`, `False`, `0`, `0.0`, `""` and **empty collections** (`[]`, `{}`, `set()`, `()`). Unlike JS, an empty list is falsy, so `if not items:` means "the list is empty".
- **f-strings**: `f"{name} has {count} jobs"`, with formatting after a colon: `f"{price:.2f}"` (2 decimals), `f"{n:,}"` (1,000,000), `f"{x!r}"` (the repr, with quotes for strings).
- **Numbers**: `/` always gives a float (`7 / 2` is `3.5`); `//` is **floor division** (`7 // 2` is `3`) and `%` the remainder. Ints never overflow: `2 ** 100` is exact.
- **Words, not symbols**: `and`, `or`, `not`; `True`, `False`; no `++` (write `n += 1`); the ternary is `a if cond else b`.
- `and`/`or` return one of their operands, like `&&`/`||` in JS: `name or "Anonymous"`.

### interview
Python uses indentation for blocks, None instead of null and undefined, and and/or/not instead of symbols. Empty collections are falsy, so "if not items" checks for an empty list. I use "is" only for None, since it checks identity, and double equals for values. Slash always gives a float, and double slash is floor division.

## step split-bill
title: "Split a bill: //, % and f-strings"
kind: code
lang: python
check: lib
minutes: 5

### concept
Money is best kept in **whole cents** (ints), never floats: `0.1 + 0.2` is `0.30000000000000004` in Python too.

To split an amount into equal parts:

- `total // people` is the share each person gets, rounded down;
- `total % people` is what is left over (always smaller than `people`).

The left-over cents go one each to the first people, so the shares add up exactly to the total.

To show cents as money: `cents / 100` gives a float, and `f"{value:.2f}"` shows it with two decimals.

### interview
I keep money in integer cents to avoid float rounding errors. To split a bill I use floor division for the base share and the modulo remainder for the extra cents, so the parts always add up to the total. For display I use an f-string with a format spec like ".2f".

### task
Finish both functions:

1. `split_bill(total_cents, people)` returns a **list** of `people` ints that add up to `total_cents`. The first `total_cents % people` people pay **one cent more**. `split_bill(1000, 3)` is `[334, 333, 333]`. If `people` is less than 1, raise `ValueError`.
2. `money(cents)` returns the amount as text with a dollar sign and two decimals: `money(33400)` is `"$334.00"`, `money(5)` is `"$0.05"`.

### hints
1. Work out the base share with floor division and the left-over with the remainder operator, before you build the list.
2. Build the list with a loop over range of people: person number i gets one more cent while i is smaller than the left-over.
3. For money, divide by 100 and use an f-string with the two-decimals format spec after a colon.

## step is-or-equals
title: "== or is?"
kind: predict
minutes: 3
answer: 2

### concept
`==` asks "do these have the same value?" (it calls `__eq__`). `is` asks "are these the very same object in memory?".

```python
a = [1, 2]
b = [1, 2]
c = a
```

`a == b` is `True` (same values), but `a is b` is `False`: two separate lists. `c is a` is `True`: `c` is just another name for the same list, so `c.append(3)` changes `a` too.

Never use `is` to compare numbers or strings. It can seem to work for small ones (CPython reuses some objects), and then fail for others.

### interview
Double equals compares values and calls __eq__; "is" compares identity, whether two names point to the same object. Assigning a list to a new name doesn't copy it, so both names see every change. I use "is" only for singletons like None.

### task
What does this print?

```python
a = [1, 2]
b = a
c = [1, 2]
b.append(3)
print(a == c, a is b, len(a))
```

### choices
1. `True True 2`
2. `True False 3`
3. `False True 3`
4. `False False 2`

### why
`b = a` doesn't copy: `b` is the same list, so `append` changes `a` too, and `len(a)` is 3. Now `a` is `[1, 2, 3]` and `c` is `[1, 2]`, so `a == c` is `False`. `a is b` is `True`: one object, two names.
