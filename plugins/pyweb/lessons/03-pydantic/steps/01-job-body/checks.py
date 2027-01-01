STACK = "fastapi"


def check(ctx, t):
    m = ctx.app("JobIn")
    if not m:
        return
    c = ctx.client(m.app)
    res = c.post("/jobs", json={"title": "  Backend developer ", "salary_min": 10, "salary_max": 20,
                                "tags": ["Python", " fastapi ", "python", "SQL"]})
    if t.status(res, 201, "A good job is a 201"):
        got = ctx.body(res)
        t.equal(got.get("title"), "Backend developer", "The title is stored without the spaces at its ends")
        t.equal((got.get("salary_min"), got.get("salary_max")), (10, 20), "The salary is stored")
        t.equal(got.get("tags"), ["python", "fastapi", "sql"], "The tags are in lower case, each one once, in order")
    res = c.post("/jobs", json={"title": "QA"})
    if t.status(res, 201, "Only the title is required"):
        got = ctx.body(res)
        t.equal({k: got.get(k, "missing") for k in ("salary_min", "salary_max", "tags")},
                {"salary_min": None, "salary_max": None, "tags": []}, "The rest has defaults")

    def refused(body, label, why=None):
        t.status(c.post("/jobs", json=body), 422, label, why)

    refused({}, "No title is a 422")
    refused({"title": "   "}, "A title of spaces is a 422", "Remove the spaces before the length is checked.")
    refused({"title": "x" * 121}, "121 characters is too long")
    t.status(c.post("/jobs", json={"title": " " + "x" * 120}), 201, "120 characters is allowed")
    refused({"title": "QA", "salary_min": -1}, "A negative salary is a 422")
    refused({"title": "QA", "salary_min": 20, "salary_max": 10}, "A maximum below the minimum is a 422")
    refused({"title": "QA", "salary_min": 5, "salary_max": 0}, "Also when the maximum is 0",
            "0 counts as false in Python: compare with None.")
    t.status(c.post("/jobs", json={"title": "QA", "salary_min": 10, "salary_max": 10}), 201, "Equal is fine")
    t.status(c.post("/jobs", json={"title": "QA", "salary_max": 10}), 201, "A maximum alone is fine")
    refused({"title": "QA", "sallary_min": 10}, "An unknown field is a 422",
            "Left alone, the client's typo would be dropped without a word.")
