JOBS = [
    {"title": "Data engineer", "salary": 90},
    {"title": "Backend", "salary": 120},
    {"title": "API developer", "salary": 120},
    {"title": "QA", "salary": 60},
]


def check(ctx, t):
    m = ctx.load("make_limiter", "rank_jobs")
    if not m:
        return
    allow = m.make_limiter(2)
    try:
        got = [allow() for _ in range(4)]
    except UnboundLocalError as err:
        t.fail("allow() runs", f"UnboundLocalError: {err}. Assigning to calls makes it local to allow(); declare it nonlocal.")
        return
    t.equal(got, [True, True, False, False], "make_limiter(2): two calls allowed, then refused")
    a, b = m.make_limiter(1), m.make_limiter(1)
    t.equal([a(), b(), a()], [True, True, False], "Two limiters keep separate counts")
    jobs = list(JOBS)
    ranked = m.rank_jobs(jobs)
    t.equal([j["title"] for j in ranked or []], ["API developer", "Backend", "Data engineer", "QA"],
            "Salary high to low, then title A to Z")
    t.equal(jobs, JOBS, "The list you were given is not changed",
            "list.sort() sorts in place. Use sorted() to return a new list.")
