STACK = "sql"


def check(ctx, t):
    m = ctx.app()
    if not m:
        return
    import db
    import models
    from sqlalchemy.orm import Session

    def seed(first, count):
        with Session(db.engine) as s:
            for n in range(first, first + count):
                s.add(models.Company(name=f"Company {n}", jobs=[models.Job(title=f"Job {n}-{k}") for k in range(n % 3)]))
            s.commit()

    db.Base.metadata.create_all(db.engine)
    seed(1, 10)
    c = ctx.client(m.app)
    companies = [{"name": f"Company {n}", "jobs": [f"Job {n}-{k}" for k in range(n % 3)]} for n in range(1, 11)]
    jobs = [{"title": j, "company": x["name"]} for x in companies for j in x["jobs"]]

    with ctx.sql(db.engine, "GET /companies") as sent:
        res = c.get("/companies")
    t.equal(ctx.body(res), companies, "GET /companies has the same JSON, also for companies without jobs")
    t.ok(1 <= len(sent.all) <= 2, "GET /companies needs at most 2 statements",
         f"It sent {len(sent.all)} statements for 10 companies.")
    with ctx.sql(db.engine, "GET /jobs") as sent:
        res = c.get("/jobs")
    t.equal(ctx.body(res), jobs, "GET /jobs has the same JSON")
    t.ok(1 <= len(sent.all) <= 2, "GET /jobs needs at most 2 statements", f"It sent {len(sent.all)} statements for {len(jobs)} jobs.")

    seed(11, 30)
    with ctx.sql(db.engine) as sent:
        c.get("/companies")
        c.get("/jobs")
    t.ok(2 <= len(sent.all) <= 4, "With 40 companies the number stays the same", f"Now both together sent {len(sent.all)} statements.")
