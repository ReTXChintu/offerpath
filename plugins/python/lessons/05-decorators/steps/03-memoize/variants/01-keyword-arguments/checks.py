def check(ctx, t):
    m = ctx.load("memoize")
    if not m:
        return
    calls = []

    @m.memoize
    def price(amount, tax=0, discount=0):
        calls.append((amount, tax, discount))
        return amount * (100 + tax - discount) // 100

    t.equal(price(100, tax=5), 105, "price(100, tax=5) is 105")
    t.equal(price(100, tax=18), 118, "price(100, tax=18) is 118, not the cached 105",
            "The keyword arguments must be part of the cache key.")
    t.equal(price(100, tax=5), 105, "price(100, tax=5) again comes from the cache")
    t.equal(price(100, discount=10, tax=5), price(100, tax=5, discount=10), "Keyword order doesn't matter")
    t.equal(len(calls), 3, "The function ran 3 times for 3 different calls",
            f"It ran {len(calls)} times. Build the key from args and the sorted keyword items.")
    t.equal(len(getattr(price, "cache", {})), 3, "wrapper.cache has 3 entries")
    t.equal(price.__name__, "price", "It keeps the name")
