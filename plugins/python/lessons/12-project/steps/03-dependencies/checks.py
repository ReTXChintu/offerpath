def check(ctx, t):
    m = ctx.load("app", "resolve_args", "Depends", "HTTPException")
    if not m:
        return
    app = m.app
    status, body = app.handle("POST", "/jobs", {"title": "Backend", "company": "Acme", "tags": ["python"]})
    t.equal((status, body), (201, {"id": 1, "title": "Backend", "company": "Acme", "salary": None, "tags": ["python"]}),
            "POST /jobs creates job 1 (201), with the repo injected",
            f"Got {status}: {body!r}. Parameters with a Depends default get the dependency's result.")
    app.handle("POST", "/jobs", {"title": "Data", "company": "Gamma", "tags": ["python", "sql"]})
    t.equal(app.handle("GET", "/jobs/2")[0], 200, "GET /jobs/2 finds job 2 (the path text is converted to an int)",
            'Convert path values with the type hint: "2" must become 2.')
    t.equal(app.handle("GET", "/jobs/abc"), (422, {"detail": "job_id must be int"}), "GET /jobs/abc is a 422")
    t.equal(app.handle("GET", "/jobs/9"), (404, {"detail": "Job 9 not found"}), "GET /jobs/9 is a 404")
    status, body = app.handle("GET", "/jobs?tag=sql")
    t.equal((status, [j["id"] for j in body.get("items", [])]), (200, [2]), "GET /jobs?tag=sql filters by the query")
    status, body = app.handle("GET", "/jobs?limit=1")
    t.equal(len(body.get("items", [])), 1, "GET /jobs?limit=1 converts limit to an int")
    t.equal(app.handle("GET", "/jobs?limit=lots"), (422, {"detail": "limit must be int"}), "limit=lots is a 422")
    t.equal(app.handle("POST", "/jobs", {"title": "x"})[0], 422, "A bad body is a 422")
    t.equal(app.handle("DELETE", "/jobs/1"), (204, None), "DELETE /jobs/1 is a 204")

    calls = []

    def get_db():
        calls.append(1)
        return object()

    def handler(a: int, db=m.Depends(get_db), same=m.Depends(get_db), note: str = "none", body=None):
        return a

    kwargs = m.resolve_args(handler, {"a": "7"}, {}, {"x": 1})
    t.equal(kwargs.get("a"), 7, "Path text becomes an int")
    t.ok(kwargs.get("db") is not None and kwargs.get("db") is kwargs.get("same"), "Two parameters with one dependency share one value")
    t.equal(len(calls), 1, "The dependency is called once per request", f"get_db was called {len(calls)} times.")
    t.equal((kwargs.get("note"), kwargs.get("body")), ("none", {"x": 1}), "Defaults and the body are filled in")
    err = t.raises(m.HTTPException, m.resolve_args, handler, {}, {}, None, label="A missing required parameter raises HTTPException")
    if err is not None:
        t.equal((err.status_code, err.detail), (422, "a is required"), 'It is a 422 with "a is required"')
