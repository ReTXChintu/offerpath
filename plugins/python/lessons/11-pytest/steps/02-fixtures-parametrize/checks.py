import ast

FILE = "test_cart.py"
LIMIT = 10

MUTANTS = [
    ("ignores the quantity", "price * qty for", "price for"),
    ("gives the wrong discount", "(100 - self.COUPONS[coupon])", "(100 - 2 * self.COUPONS[coupon])"),
    ("ignores an unknown coupon", 'raise ValueError(f"unknown coupon {coupon}")', "return subtotal"),
    ("accepts a quantity of 0", "if qty < 1:", "if qty < 0:"),
]


def decorator_names(fn):
    names = []
    for d in fn.decorator_list:
        target = d.func if isinstance(d, ast.Call) else d
        names.append(ast.unparse(target))
    return names


def check(ctx, t):
    tree = ctx.tree()
    funcs = [n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef)]
    fixture = next((f for f in funcs if f.name == "cart" and any(n.endswith("fixture") for n in decorator_names(f))), None)
    t.ok(fixture is not None, "There is a fixture named cart", "Decorate a function named cart with @pytest.fixture.")
    users = [f.name for f in funcs if f.name.startswith("test") and any(a.arg == "cart" for a in f.args.args)]
    t.ok(len(users) >= 2, f"Tests use the cart fixture ({len(users)})", "Give your tests a parameter named cart to get the fixture.")
    t.ok(any(any(n.endswith("parametrize") for n in decorator_names(f)) for f in funcs),
         "A test is parametrized", "Use @pytest.mark.parametrize for the totals with and without coupons.")
    original = ctx.read("cart.py")
    good = ctx.pytest()
    first = good.first_failure()
    t.ok(good.ok, f"Your {good.collected} tests pass on the real Cart",
         (f'"{first["name"]}" fails on the correct code: {first["message"]}' if first else good.output[-600:]))
    if not good.ok:
        return
    t.ok(good.collected >= 5, f"At least 5 tests run ({good.collected}); each parametrize row counts",
         "Parametrize the totals with three rows, and add the two error tests.")
    for name, old, new in MUTANTS:
        if old not in original:
            t.fail(f"Mutant: {name}", "The check could not build this mutant.")
            continue
        ctx.write("cart.py", original.replace(old, new, 1))
        r = ctx.pytest()
        t.ok(r.failed or r.errors, f"Catches a Cart that {name}",
             f"A Cart that {name} still passes all your tests. Add a test or a row that shows it.")
    ctx.write("cart.py", original)
