FILE = "test_slug.py"
LIMIT = 10

MUTANTS = [
    ("forgets to lower-case", "title.lower()", "title"),
    ("makes a dash per character, not per run", '"[^a-z0-9]+"', '"[^a-z0-9]"'),
    ("keeps dashes at the ends", '.strip("-")', ""),
    ("returns an empty slug instead of raising", 'raise ValueError("title is empty")', 'return ""'),
    ("ignores max_length", "slug[:max_length]", "slug"),
]


def check(ctx, t):
    original = ctx.read("slug.py")
    good = ctx.pytest()
    if good.collected == 0:
        t.fail("Your tests are found", "pytest found no tests. Name each test function test_something.\n" + good.output[-600:])
        return
    first = good.first_failure()
    t.ok(good.ok, f"Your {good.collected} tests pass on the real slugify",
         f'"{first["name"]}" fails on the correct code: {first["message"]}' + (f' (your code, line {first["line"]})' if first and first["line"] else "")
         if first else good.output[-600:])
    if not good.ok:
        return
    t.ok(ctx.uses("With") and "raises" in ctx.code, "A test uses pytest.raises",
         "Check the error case with the pytest.raises context manager.")
    for name, old, new in MUTANTS:
        if old not in original:
            t.fail(f"Mutant: {name}", "The check could not build this mutant.")
            continue
        ctx.write("slug.py", original.replace(old, new, 1))
        r = ctx.pytest()
        t.ok(r.failed or r.errors, f"Catches a slugify that {name}",
             f"A slugify that {name} still passes all your tests. Add a test that shows this rule.")
    ctx.write("slug.py", original)
