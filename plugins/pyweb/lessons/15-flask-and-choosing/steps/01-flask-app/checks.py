STACK = "flask"


def check(ctx, t):
    m = ctx.load("create_app")
    if not m:
        return
    jobs = lambda: {1: {"id": 1, "title": "Backend developer"}, 5: {"id": 5, "title": "QA"}}
    c = ctx.flask_client(m.create_app(jobs()))

    def error(res, status, label):
        if t.status(res, status, f"{label} is a {status}"):
            got = ctx.body(res)
            t.ok(isinstance(got, dict) and list(got) == ["error"] and isinstance(got["error"], str) and got["error"],
                 f"{label}: the error is JSON", f"Expected an object with one text, error. Got {ctx.show(got)}.")

    res = c.get("/jobs/1")
    if t.status(res, 200, "GET /jobs/1 finds the job"):
        t.equal(ctx.body(res), {"id": 1, "title": "Backend developer"}, "It is the right one")
    error(c.get("/jobs/99"), 404, "An unknown job")
    error(c.get("/nowhere"), 404, "An unknown path")
    error(c.delete("/jobs/1"), 405, "A wrong method")
    res = c.post("/jobs", json={"title": "Data engineer"})
    if t.status(res, 201, "POST /jobs creates a job"):
        t.equal(ctx.body(res), {"id": 6, "title": "Data engineer"}, "Its id is one above the highest", "With jobs 1 and 5, the next one is 6.")
        t.status(c.get("/jobs/6"), 200, "And it can be read")
    for body, label in (({}, "No title"), ({"title": "  "}, "A blank title"), ({"title": 5}, "A title that is a number"),
                        (["title"], "A list as the body")):
        error(c.post("/jobs", json=body), 400, label)
    error(c.post("/jobs", data="{oops", content_type="application/json"), 400, "Broken JSON")
    other = ctx.flask_client(m.create_app({}))
    error(other.get("/jobs/1"), 404, "A second app with no jobs")
    res = other.post("/jobs", json={"title": "First"})
    if t.status(res, 201, "The second app can create its first job"):
        t.equal(ctx.body(res).get("id"), 1, "With the id 1")
