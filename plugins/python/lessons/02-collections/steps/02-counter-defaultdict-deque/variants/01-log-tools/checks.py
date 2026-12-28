LOGS = [
    {"service": "api", "level": "INFO", "message": "started"},
    {"service": "db", "level": "ERROR", "message": "timeout"},
    {"service": "api", "level": "ERROR", "message": "500 on /jobs"},
    {"service": "api", "level": "INFO", "message": "GET /health"},
    {"service": "worker", "level": "ERROR", "message": "job 7 failed"},
    {"service": "api", "level": "INFO", "message": "GET /jobs"},
]


def check(ctx, t):
    m = ctx.load("level_counts", "messages_by_service", "LastErrors")
    if not m:
        return
    t.equal(m.level_counts(LOGS), [("INFO", 3), ("ERROR", 3)], "level_counts: each level with its count, most common first (ties in first-seen order)")
    groups = m.messages_by_service(LOGS)
    t.equal(groups, {"api": ["started", "500 on /jobs", "GET /health", "GET /jobs"], "db": ["timeout"], "worker": ["job 7 failed"]},
            "messages_by_service groups every message by service")
    t.ok(type(groups) is dict, "It returns a plain dict", f"It returned a {type(groups).__name__}. Wrap it in dict().")
    last = m.LastErrors(2)
    for log in LOGS:
        last.add(log)
    t.equal(last.messages(), ["500 on /jobs", "job 7 failed"], "LastErrors(2) keeps the last 2 errors only")
