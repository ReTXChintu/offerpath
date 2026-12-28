def flaky(failures, error=ConnectionError):
    """A function that fails `failures` times, then returns "ok"."""
    state = {"calls": 0}

    def fetch(x=1):
        state["calls"] += 1
        if state["calls"] <= failures:
            raise error(f"attempt {state['calls']} failed")
        return f"ok {x}"

    return fetch, state


def check(ctx, t):
    m = ctx.load("retry")
    if not m:
        return
    try:
        deco = m.retry(3)
    except TypeError as err:
        t.fail("retry(3) gives a decorator", f"retry(3) raised TypeError: {err}. retry takes the settings, and returns the decorator.")
        return
    fetch, state = flaky(2)
    t.equal(deco(fetch)(x=5), "ok 5", "Two failures, then success: returns the result")
    t.equal(state["calls"], 3, "It took 3 calls")
    fetch, state = flaky(10)
    wrapped = m.retry(3, on=(ConnectionError,))(fetch)
    err = t.raises(ConnectionError, wrapped, label="Every attempt fails: the error is raised")
    t.equal(state["calls"], 3, "It stops after 3 attempts")
    if err is not None:
        t.equal(str(err), "attempt 3 failed", "The last error is the one raised")
    fetch, state = flaky(5, error=TypeError)
    t.raises(TypeError, m.retry(3, on=(ConnectionError,))(fetch), label="An error not in `on` is raised at once")
    t.equal(state["calls"], 1, "No retry for an error not in `on`",
            "Catch only the types in `on`: name the tuple in the except clause.")
    fetch, state = flaky(0)
    t.equal(m.retry(3)(fetch)(), "ok 1", "Success at once: one call")
    t.equal(state["calls"], 1, "Only one call when the first works")
    t.equal(m.retry(2)(fetch).__name__, "fetch", "It keeps the name", "Use functools.wraps(fn) on the wrapper.")
