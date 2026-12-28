def errors_of(m, data):
    try:
        m.parse_job(data)
    except m.ValidationError as err:
        return err.errors
    return None


def check(ctx, t):
    m = ctx.load("parse_job", "JobIn", "ValidationError")
    if not m:
        return
    job = m.parse_job({"title": "  Backend dev ", "company": "Acme", "salary": 120000, "tags": ["python"]})
    t.equal(job, m.JobIn("Backend dev", "Acme", 120000, ["python"]), "A good body gives a JobIn, with the title stripped")
    t.equal(m.parse_job({"title": "QA", "company": "Beta"}), m.JobIn("QA", "Beta", None, []),
            "salary and tags are optional")
    try:
        got = errors_of(m, {})
    except Exception as err:
        t.fail("A missing field is a validation error", f"It raised {ctx.describe(err)}. Check each field and collect errors instead.")
        return
    t.equal(got, [{"field": "title", "message": "is required"}, {"field": "company", "message": "is required"}],
            "An empty body: title and company are required (both reported)",
            "Collect every error before raising, in the field order of the task.")
    got = errors_of(m, {"title": "   ", "company": "Acme", "salary": -5, "tags": "python", "remote": True, "boss": "x"})
    t.equal(got, [
        {"field": "title", "message": "is required"},
        {"field": "salary", "message": "must be a whole number of 0 or more"},
        {"field": "tags", "message": "must be a list of strings"},
        {"field": "boss", "message": "is not allowed"},
        {"field": "remote", "message": "is not allowed"},
    ], "Every problem at once, in order, unknown keys sorted")
    t.equal(errors_of(m, {"title": "x" * 101, "company": "A"}), [{"field": "title", "message": "must be at most 100 characters"}],
            "A 101-character title is too long")
    t.equal(errors_of(m, {"title": "Dev", "company": "A", "salary": True}),
            [{"field": "salary", "message": "must be a whole number of 0 or more"}],
            "salary True is refused (a bool is an int in Python)",
            "isinstance(True, int) is True. Refuse bools before checking for an int.")
    t.equal(errors_of(m, {"title": "Dev", "company": "A", "salary": 10.5}),
            [{"field": "salary", "message": "must be a whole number of 0 or more"}], "salary 10.5 is refused")
    t.equal(errors_of(m, {"title": "Dev", "company": "A", "tags": ["a", 1]}),
            [{"field": "tags", "message": "must be a list of strings"}], "tags with a number are refused")
    t.equal(errors_of(m, {"title": 42, "company": "A"}), [{"field": "title", "message": "is required"}],
            "A title that is not a str is refused")
