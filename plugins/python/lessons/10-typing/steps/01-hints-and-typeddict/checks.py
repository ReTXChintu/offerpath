import typing

JOBS = [
    {"title": "Backend", "salary": 120, "remote": True},
    {"title": "QA", "salary": 60},
    {"title": "Data", "salary": 90, "remote": False},
]


def hints(fn):
    try:
        return typing.get_type_hints(fn)
    except Exception as err:  # a hint that doesn't resolve
        return {"error": str(err)}


def check(ctx, t):
    m = ctx.load("JobDict", "find_job", "average_salary", "remote_titles")
    if not m:
        return
    J = m.JobDict
    t.ok(typing.is_typeddict(J), "JobDict is a TypedDict", "Make JobDict a class that subclasses TypedDict.")
    t.equal(getattr(J, "__required_keys__", None), frozenset({"title", "salary"}), "title and salary are required keys")
    t.equal(getattr(J, "__optional_keys__", None), frozenset({"remote"}), "remote is an optional key",
            "Wrap remote's type in NotRequired.")
    t.equal(hints(m.find_job), {"jobs": list[J], "title": str, "return": J | None},
            "find_job(jobs: list[JobDict], title: str) -> JobDict | None")
    t.equal(hints(m.average_salary), {"jobs": list[J], "return": float | None},
            "average_salary(jobs: list[JobDict]) -> float | None")
    t.equal(hints(m.remote_titles), {"jobs": list[J], "return": list[str]},
            "remote_titles(jobs: list[JobDict]) -> list[str]")
    t.equal(m.find_job(JOBS, "qa"), JOBS[1], 'find_job(jobs, "qa") finds QA (case does not matter)')
    t.equal(m.find_job(JOBS, "Designer"), None, "No match: None")
    t.equal(m.average_salary(JOBS), 90.0, "The average salary is 90.0")
    t.equal(m.average_salary([]), None, "No jobs: None (not a ZeroDivisionError)")
    t.equal(m.remote_titles(JOBS), ["Backend"], "Only Backend is remote; QA has no remote key")
