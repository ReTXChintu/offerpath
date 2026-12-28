import inspect
import itertools

LIMIT = 4


def check(ctx, t):
    m = ctx.load("chunks", "flatten")
    if not m:
        return
    t.ok(inspect.isgeneratorfunction(m.chunks), "chunks is a generator function", "Use yield in chunks, not return of a list.")
    if not inspect.isgeneratorfunction(m.chunks):
        return
    t.equal(list(m.chunks(range(5), 2)), [[0, 1], [2, 3], [4]], "chunks(range(5), 2) gives [[0, 1], [2, 3], [4]]")
    t.equal(list(m.chunks([1, 2, 3, 4], 2)), [[1, 2], [3, 4]], "No empty chunk at the end")
    t.equal(list(m.chunks([], 3)), [], "Nothing in, nothing out")
    endless = itertools.count(1)
    gen = m.chunks(endless, 3)
    t.equal([next(gen), next(gen)], [[1, 2, 3], [4, 5, 6]], "It works on an endless generator")
    t.equal(next(endless), 7, "It took only the items it needed (the next one is 7)")
    gen = m.chunks([1], 0)
    t.raises(ValueError, next, gen, label="Size 0 raises ValueError when used")
    t.equal(list(m.flatten([1, [2, [3, 4]], 5])), [1, 2, 3, 4, 5], "flatten([1, [2, [3, 4]], 5])",
            "Nested values are missing. Calling flatten on a sub-list only makes a generator: hand its values out with yield from.")
    t.equal(list(m.flatten([[[["deep"]]], [], "ab"])), ["deep", "ab"], "Any depth; strings stay whole")
    t.ok(ctx.uses("YieldFrom", inside="flatten"), "flatten uses yield from")
