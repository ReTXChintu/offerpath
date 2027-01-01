STACK = "fastapi"


def check(ctx, t):
    m = ctx.app("JOBS")
    if not m:
        return
    c = ctx.client(m.app)
    res = c.get("/jobs/7")
    if t.status(res, 200, "GET /jobs/7 finds the job"):
        t.equal(ctx.body(res), m.JOBS[6], "It is job 7")
    res = c.get("/jobs/999")
    if t.status(res, 404, "GET /jobs/999 is a 404"):
        t.equal(ctx.body(res), {"detail": "Job not found"}, "The 404 says what is missing")
    t.status(c.get("/jobs/abc"), 422, "GET /jobs/abc is a 422", "The type hint on job_id does this for you.")

    res = c.get("/jobs")
    if t.status(res, 200, "GET /jobs works with no parameters"):
        data = ctx.body(res)
        t.equal((data.get("total"), len(data.get("items", []))), (30, 20), "By default: 20 of 30 jobs")
    res = c.get("/jobs?status=applied&limit=3&offset=2")
    if t.status(res, 200, "status, limit and offset work together"):
        data = ctx.body(res)
        t.equal((data.get("total"), [j["id"] for j in data.get("items", [])]), (10, [7, 10, 13]),
                "total counts every match, items is the page")
    res = c.get("/jobs?limit=abc&offset=-1")
    if t.status(res, 422, "limit=abc is a 422"):
        where = sorted(str(e["loc"][-1]) for e in ctx.body(res)["detail"])
        t.equal(where, ["limit", "offset"], "The 422 lists both problems at once")
    for bad in ("limit=0", "limit=51", "offset=-1", "status=pending"):
        t.status(c.get(f"/jobs?{bad}"), 422, f"{bad} is a 422")
    t.status(c.get("/jobs?limit=50"), 200, "limit=50 is still allowed")
