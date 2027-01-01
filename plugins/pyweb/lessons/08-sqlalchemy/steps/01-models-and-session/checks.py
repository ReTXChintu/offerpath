STACK = "sql"


def check(ctx, t):
    m = ctx.app("Job", "Company")
    if not m:
        return
    import db
    from sqlalchemy import inspect, select
    from sqlalchemy.exc import IntegrityError
    from sqlalchemy.orm import Session

    db.Base.metadata.create_all(db.engine)
    with Session(db.engine) as s:
        s.add_all([m.Company(name="Acme"), m.Company(name="Beta")])
        s.commit()

    look = inspect(db.engine)
    columns = {c["name"]: c for c in look.get_columns("jobs")}
    want = {"id", "title", "status", "company_id"}
    if not t.ok(want <= columns.keys(), "The table jobs has id, title, status and company_id",
                f"Missing: {', '.join(sorted(want - columns.keys()))}."):
        return
    t.ok(not any(columns[n]["nullable"] for n in want), "None of them may be empty",
         "A type without None makes the column NOT NULL.")
    t.equal([(f["constrained_columns"], f["referred_table"]) for f in look.get_foreign_keys("jobs")],
            [(["company_id"], "companies")], "company_id is a foreign key to companies")

    c = ctx.client(m.app)
    res = c.post("/jobs", json={"title": "Backend", "company_id": 1})
    if t.status(res, 201, "POST /jobs creates a job"):
        t.equal(ctx.body(res), {"id": 1, "title": "Backend", "company_id": 1, "status": "open"}, "It is open by default")
    t.status(c.post("/jobs", json={"title": "Backend", "company_id": 2}), 201, "Another company may use the same title")
    res = c.post("/jobs", json={"title": "Backend", "company_id": 1})
    t.status(res, 409, "The same title at the same company is a 409")
    t.status(c.post("/jobs", json={"title": "QA", "company_id": 99}), 404, "An unknown company is a 404")
    t.equal(len(ctx.body(c.get("/jobs"))), 2, "The refused jobs are not stored")

    with Session(db.engine) as s:
        try:
            s.add(m.Job(title="Backend", company_id=1))
            s.commit()
        except IntegrityError:
            t.good("The database itself refuses the duplicate")
        else:
            t.fail("The database itself refuses the duplicate",
                   "A direct insert of the same job worked, so two requests at once would both get in. The table needs the constraint.")
            return
    with Session(db.engine) as s:
        s.add(m.Job(title="Old one", company_id=2, status="closed"))
        s.commit()
        company = s.get(m.Company, 2)
        t.equal(sorted(j.title for j in company.jobs), ["Backend", "Old one"], "company.jobs lists its jobs")
        t.ok(s.scalars(select(m.Job).where(m.Job.title == "Old one")).one().company is company, "job.company is the company")
    titles = lambda res: [j["title"] for j in ctx.body(res)] if res.status_code == 200 else ctx.body(res)
    t.equal(titles(c.get("/jobs")), ["Backend", "Backend", "Old one"], "GET /jobs lists all, by id")
    t.equal(titles(c.get("/jobs?status=closed")), ["Old one"], "GET /jobs?status=closed filters")
    t.status(c.get("/jobs/1"), 200, "GET /jobs/1 finds the job")
    t.status(c.get("/jobs/99"), 404, "GET /jobs/99 is a 404")
