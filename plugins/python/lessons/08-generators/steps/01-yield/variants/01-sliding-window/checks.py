import inspect
import itertools

LIMIT = 4


def check(ctx, t):
    m = ctx.load("sliding")
    if not m:
        return
    t.ok(inspect.isgeneratorfunction(m.sliding), "sliding is a generator function", "Use yield, not return of a list.")
    if not inspect.isgeneratorfunction(m.sliding):
        return
    t.equal(list(m.sliding([1, 2, 3, 4], 2)), [(1, 2), (2, 3), (3, 4)], "sliding([1, 2, 3, 4], 2)")
    t.equal(list(m.sliding("abcd", 3)), [("a", "b", "c"), ("b", "c", "d")], "Windows of 3 over a string")
    t.equal(list(m.sliding([1, 2], 3)), [], "Too few items: nothing")
    endless = itertools.count(1)
    gen = m.sliding(endless, 2)
    t.equal([next(gen), next(gen)], [(1, 2), (2, 3)], "It works on an endless generator")
    t.equal(next(endless), 4, "It took only what it needed (the next item is 4)")
