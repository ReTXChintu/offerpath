LIMIT = 4


def check(ctx, t):
    m = ctx.load("memoize")
    if not m:
        return
    calls = []

    @m.memoize
    def square(n):
        calls.append(n)
        return n * n

    t.equal([square(4), square(4), square(5)], [16, 16, 25], "Results are right")
    t.equal(calls, [4, 5], "square(4) is computed once",
            f"The function ran for {calls}. Keep the cache outside the wrapper, so it lasts between calls.")
    cache = getattr(square, "cache", None)
    t.equal(cache, {(4,): 16, (5,): 25}, "wrapper.cache maps argument tuples to results",
            "Attach the cache dict to the wrapper as wrapper.cache.")
    t.equal(square.__name__, "square", "It keeps the name")

    @m.memoize
    def fib(n):
        return n if n < 2 else fib(n - 1) + fib(n - 2)

    t.equal(fib(80), 23416728348467685, "fib(80) is 23416728348467685, at once")
    t.ok(len(getattr(fib, "cache", {})) == 81, "fib's cache has 81 entries (0 to 80)")
