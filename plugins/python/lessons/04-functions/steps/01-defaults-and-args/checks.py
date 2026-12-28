import inspect


def check(ctx, t):
    m = ctx.load("add_tag", "make_url")
    if not m:
        return
    t.equal(m.add_tag("a"), ["a"], 'add_tag("a") is ["a"]')
    second = m.add_tag("b")
    t.equal(second, ["b"], 'A second add_tag("b") starts fresh: ["b"]',
            f'It returned {second!r}: the default list is shared between calls. Default to None and make the list inside.')
    mine = ["x"]
    out = m.add_tag("y", mine)
    t.ok(out is mine and mine == ["x", "y"], "A list you pass is appended to and returned",
         "When a list is passed in, append to that same list and return it.")
    t.equal(m.make_url("api.dev", "users", 42), "https://api.dev/users/42", 'make_url("api.dev", "users", 42)')
    t.equal(m.make_url("api.dev"), "https://api.dev", "No parts: just the base")
    t.equal(m.make_url("api.dev", "jobs", page=2, q="python"), "https://api.dev/jobs?page=2&q=python",
            "Query items in order: ?page=2&q=python")
    t.equal(m.make_url("api.dev", "health", secure=False), "http://api.dev/health", "secure=False gives http://")
    params = inspect.signature(m.make_url).parameters
    secure = params.get("secure")
    t.ok(secure is not None and secure.kind is inspect.Parameter.KEYWORD_ONLY, "secure is keyword-only",
         "Put secure after *parts in the signature, so callers must name it.")
