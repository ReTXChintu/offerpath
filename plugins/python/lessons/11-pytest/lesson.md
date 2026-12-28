---
id: pytest
title: Testing with pytest
order: 11
minutes: 15
interviewWeight: 3
topics: [python, pytest, testing, unit tests, fixtures, parametrize, tdd]
---

## step first-tests
title: Test functions, assert and pytest.raises
kind: code
lang: python
check: lib
minutes: 7

### concept
**pytest** is Python's Jest. It finds files named `test_*.py`, runs every function named `test_*`, and a test fails when it raises. Real pytest 9 runs your tests here.

- Check with the plain **`assert`**: `assert slugify("Hi") == "hi"`. No `expect(...).toBe(...)`: pytest rewrites `assert` statements, so a failure shows both sides (`assert 'Hi' == 'hi'`).
- **Expected errors**: `with pytest.raises(ValueError):` around the call; the test fails if nothing is raised. `match="empty"` also checks the message (a regex).
- Floats: `assert total == pytest.approx(0.3)`.
- Name tests by behaviour: `test_empty_title_raises`, not `test_1`. One idea per test.

In this step, **you write the tests**. The checks run them on the real `slugify` (they must pass), and then on broken copies of it, **mutants**. A good test suite fails on each mutant. This is the same idea as the Testing plugin's mutants, and as mutation testing tools.

### interview
pytest discovers test_ files and functions and uses plain assert statements, which it rewrites to show both sides of a failed comparison. pytest.raises checks expected exceptions, optionally matching the message, and pytest.approx compares floats. I name tests after the behaviour they protect, and judge a suite by whether it fails when the code is broken, not only by coverage.

### task
`slug.py` (next to your test file) has this function:

```python
import re

def slugify(title, max_length=50):
    if not title or not title.strip():
        raise ValueError("title is empty")
    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
    return slug[:max_length].rstrip("-")
```

Write tests in `test_slug.py` (your editor) so that each of these is protected by at least one test:

1. letters are lower-cased and runs of other characters become **one** dash;
2. dashes at the start and the end are removed;
3. an empty or blank title raises `ValueError`;
4. the slug is cut to `max_length` characters.

Your tests must all pass on this `slugify`, and at least one must fail on each broken copy.

### hints
1. Import slugify from the slug module at the top of the test file. Each test function's name starts with test.
2. Pick inputs that show each rule clearly: a title with capitals and several spaces or symbols in a row, a title that starts and ends with punctuation, a blank title, and a long title with a small max length.
3. For the error case, use the raises context manager from pytest around the call.

## step fixtures-parametrize
title: Fixtures and parametrize
kind: code
lang: python
check: lib
minutes: 7

### concept
**Fixtures** are pytest's `beforeEach`, done by name:

```python
@pytest.fixture
def cart():
    c = Cart()
    c.add("pen", 250, qty=2)
    return c              # or: yield c, then clean-up code after the yield

def test_total(cart):     # pytest sees the parameter name and passes the fixture's value
    assert cart.total() == 500
```

Each test gets a **fresh** value. Fixtures can use other fixtures, and built-in ones exist: `tmp_path` (a temporary folder), `monkeypatch` (change env variables and attributes for one test), `capsys` (read what was printed).

**`@pytest.mark.parametrize`** runs one test with many inputs, like Jest's `test.each`:

```python
@pytest.mark.parametrize("code, expected", [("SAVE10", 450), ("HALF", 250)])
def test_coupons(cart, code, expected):
    ...
```

Each row is reported as its own test: `test_coupons[SAVE10-450]`.

### interview
Fixtures are functions decorated with pytest.fixture that tests request by parameter name; each test gets a fresh value, and code after a yield in the fixture runs as teardown. parametrize runs the same test with a table of inputs, each reported separately. Together they keep tests short and focused on behaviour.

### task
`cart.py` has this class:

```python
class Cart:
    COUPONS = {"SAVE10": 10, "HALF": 50}

    def __init__(self):
        self.lines = []

    def add(self, name, price, qty=1):
        if qty < 1:
            raise ValueError("qty must be at least 1")
        self.lines.append((name, price, qty))

    def total(self, coupon=None):
        subtotal = sum(price * qty for _, price, qty in self.lines)
        if coupon is None:
            return subtotal
        if coupon not in self.COUPONS:
            raise ValueError(f"unknown coupon {coupon}")
        return subtotal * (100 - self.COUPONS[coupon]) // 100
```

In `test_cart.py`:

1. write a **fixture** named `cart` that returns a `Cart` with a pen (price 250, quantity 2) and a notebook (price 300, quantity 1) in it, and use it in your tests;
2. write one **parametrized** test that checks the total with no coupon, with `"SAVE10"` and with `"HALF"`;
3. test that an unknown coupon and a quantity of 0 raise `ValueError`.

As before, your tests must pass on this `Cart` and catch each broken copy.

### hints
1. Decorate a function named cart with the fixture decorator; build the cart inside, add the two items and return it.
2. A test takes the fixture by having a parameter with the same name.
3. The parametrize mark takes the argument names as one comma-separated string and a list of tuples. The subtotal here is 800; work out the two discounted totals by hand.
