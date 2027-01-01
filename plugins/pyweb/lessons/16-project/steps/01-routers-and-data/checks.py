STACK = "sql"
FILES = ["schemas.py", "routers/jobs.py", "main.py"]
LIMIT = 10


def check(ctx, t):
    m = ctx.app()
    if not m:
        return
    import db
    import models
    from sqlalchemy.orm import Session

    db.Base.metadata.create_all(db.engine)
    with Session(db.engine) as s:
        s.add_all([models.User(email="asha@example.test"), models.User(email="ravi@example.test")])
        s.commit()
    c = ctx.client(m.app)
    asha, ravi = {"X-User-Id": "1"}, {"X-User-Id": "2"}
    good = {"title": "Backend developer", "company": "Acme"}
    res = c.post("/jobs", json={**good, "title": " Backend developer ", "salary": 100, "note": "Ask Meera"}, headers=asha)
    if not t.status(res, 201, "POST /jobs creates a job", "Is the router included in main.py?" if res.status_code == 404 else None):
        return
    first = {"id": 1, "title": "Backend developer", "company": "Acme", "status": "saved", "salary": 100}
    t.equal(ctx.body(res), first, "The answer has the five public fields")
    with Session(db.engine) as s:
        row = s.get(models.Job, 1)
        t.equal((row.owner_id, row.note), (1, "Ask Meera"), "The owner and the note are stored")
    for label, body in (("No company", {"title": "QA"}), ("A blank title", {**good, "title": "  "}),
                        ("121 characters", {**good, "company": "x" * 121}), ("An unknown status", {**good, "status": "ghosted"}),
                        ("A negative salary", {**good, "salary": -1}), ("An unknown field", {**good, "owner_id": 2})):
        t.status(c.post("/jobs", json=body, headers=asha), 422, f"{label} is a 422")
    t.ok(c.post("/jobs", json=good).status_code == 401, "Without a user it is a 401")

    for n in range(4):
        c.post("/jobs", json={"title": f"Job {n}", "company": "Beta", "status": "applied"}, headers=asha)
    c.post("/jobs", json={"title": "Ravi's job", "company": "Beta"}, headers=ravi)
    res = c.get("/jobs", headers=asha)
    if t.status(res, 200, "GET /jobs answers"):
        got = ctx.body(res)
        t.equal((got.get("total"), [j["title"] for j in got.get("items", [])]) if isinstance(got, dict) else got,
                (5, ["Job 3", "Job 2", "Job 1", "Job 0", "Backend developer"]), "It lists my jobs only, newest first")
    res = c.get("/jobs?status=applied&limit=2&offset=1", headers=asha)
    if t.status(res, 200, "The list takes status, limit and offset"):
        got = ctx.body(res)
        t.equal((got.get("total"), [j["title"] for j in got.get("items", [])]) if isinstance(got, dict) else got,
                (4, ["Job 2", "Job 1"]), "total counts all matches, items is the page")
    for bad in ("limit=0", "limit=101", "offset=-1", "status=ghosted"):
        t.status(c.get(f"/jobs?{bad}", headers=asha), 422, f"?{bad} is a 422")

    res = c.get("/jobs/1", headers=asha)
    if t.status(res, 200, "GET /jobs/1 works for its owner"):
        t.equal(ctx.body(res), first, "With the same five fields")
    res = c.patch("/jobs/1", json={"status": "interview"}, headers=asha)
    if t.status(res, 200, "PATCH /jobs/1 works"):
        t.equal(ctx.body(res), {**first, "status": "interview"}, "Only the status changed")
    with Session(db.engine) as s:
        t.equal(s.get(models.Job, 1).note, "Ask Meera", "The note is still there")
    res = c.patch("/jobs/1", json={"salary": None}, headers=asha)
    t.equal(ctx.body(res), {**first, "status": "interview", "salary": None}, "null clears the salary")
    for field in ("title", "company", "status"):
        t.status(c.patch("/jobs/1", json={field: None}, headers=asha), 422, f"null for the {field} is a 422")
    t.status(c.patch("/jobs/1", json={"title": ""}, headers=asha), 422, "An empty title is a 422 in a PATCH too")

    for method, more in (("get", {}), ("patch", {"json": {"title": "Hacked"}}), ("delete", {})):
        t.status(getattr(c, method)("/jobs/1", headers=ravi, **more), 404, f"{method.upper()} on somebody else's job is a 404")
    t.equal((ctx.body(c.get("/jobs/1", headers=asha)) or {}).get("title"), "Backend developer", "And the job is untouched")
    t.status(c.delete("/jobs/1", headers=asha), 204, "DELETE is a 204")
    t.status(c.get("/jobs/1", headers=asha), 404, "Then the job is gone")
    t.status(c.get("/jobs/99", headers=asha), 404, "An unknown id is a 404")
