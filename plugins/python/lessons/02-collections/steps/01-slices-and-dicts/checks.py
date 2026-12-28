def check(ctx, t):
    m = ctx.load("page", "newest_first", "count_words")
    if not m:
        return
    items = list(range(1, 11))
    t.equal(m.page(items, 1, 4), [1, 2, 3, 4], "Page 1 (size 4) is [1, 2, 3, 4]")
    got = m.page(items, 2, 4)
    t.equal(got, [5, 6, 7, 8], "Page 2 (size 4) is [5, 6, 7, 8]",
            "Pages count from 1: page 2 starts after the first size items." if got == [3, 4, 5, 6] else None)
    t.equal(m.page(items, 3, 4), [9, 10], "The last page can be short: [9, 10]")
    t.equal(m.page(items, 9, 4), [], "A page past the end is []")
    original = [1, 2, 3]
    t.equal(m.newest_first(original), [3, 2, 1], "newest_first([1, 2, 3]) is [3, 2, 1]")
    t.equal(original, [1, 2, 3], "The original list is not changed",
            "Your function changed the list it was given. Return a reversed copy instead.")
    counts = m.count_words("To be or not to be")
    t.equal(counts, {"to": 2, "be": 2, "or": 1, "not": 1}, 'count_words("To be or not to be")')
    t.equal(m.count_words(""), {}, "No words: an empty dict")
