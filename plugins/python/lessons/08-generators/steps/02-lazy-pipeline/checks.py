import itertools

LIMIT = 4

LOG = [
    "# nightly run",
    "2026-12-01 INFO started",
    "",
    "2026-12-01 ERROR db timeout after 30 s",
    "   ",
    "2026-12-01 WARN slow query",
    "2026-12-02 ERROR disk full",
]


def endless():
    """An endless log: one ERROR every three lines."""
    for i in itertools.count():
        endless.read = i + 1
        yield f"2026-12-03 {'ERROR' if i % 3 == 2 else 'INFO'} event {i}"


def check(ctx, t):
    m = ctx.load("parse", "only", "first")
    if not m:
        return
    try:
        parsed = list(m.parse(LOG))
    except ValueError as err:
        t.fail("parse skips blank and comment lines", f"It raised ValueError: {err}. Skip empty lines and lines starting with #.")
        return
    t.equal(parsed, [("INFO", "started"), ("ERROR", "db timeout after 30 s"), ("WARN", "slow query"), ("ERROR", "disk full")],
            "parse gives (level, message), skipping blanks and comments")
    t.equal(list(m.only("ERROR", m.parse(LOG))), [("ERROR", "db timeout after 30 s"), ("ERROR", "disk full")],
            'only("ERROR", ...) keeps the errors')
    t.equal(m.first(1, "WARN", LOG), ["slow query"], 'first(1, "WARN", log) is ["slow query"]')
    endless.read = 0
    got = m.first(2, "ERROR", endless())
    t.equal(got, ["event 2", "event 5"], "first(2, ...) on an endless log gives the first two errors")
    t.ok(endless.read <= 7, f"It read only the lines it needed ({endless.read})",
         f"It read {endless.read} lines. Every stage must be a generator, and first() takes n with islice.")
