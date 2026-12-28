import time


def check(ctx, t):
    m = ctx.load("timed")
    if not m:
        return

    def area(width, height=1):
        """Width times height."""
        time.sleep(0.03)
        return width * height

    timed_area = m.timed(area)
    t.equal(getattr(timed_area, "calls", None), 0, "calls is 0 before the first call",
            "Set the wrapper's calls attribute to 0 inside timed, before you return the wrapper.")
    t.equal(timed_area(3, height=4), 12, "It returns the function's result (12)",
            "The wrapper must return what fn returned.")
    t.equal(timed_area(2), 2, "Positional and keyword arguments are passed on")
    t.equal(getattr(timed_area, "calls", None), 2, "calls counts the calls (2)")
    ms = getattr(timed_area, "last_ms", None)
    t.ok(isinstance(ms, float) and 20 <= ms < 1000, "last_ms is the last call's time in milliseconds (about 30)",
         f"last_ms is {ms!r}. Measure with time.perf_counter() and multiply the seconds by 1000.")
    t.equal(timed_area.__name__, "area", "It keeps the name (area)", "Use functools.wraps(fn) on the wrapper.")
    t.equal(timed_area.__doc__, "Width times height.", "It keeps the docstring")

    def broken():
        time.sleep(0.02)
        raise KeyError("missing")

    timed_broken = m.timed(broken)
    t.raises(KeyError, timed_broken, label="An error still reaches the caller")
    ms = getattr(timed_broken, "last_ms", None)
    t.ok(isinstance(ms, float) and ms >= 10, "last_ms is set when the function raises too",
         "Set last_ms in a finally block, so it runs when fn raises.")
