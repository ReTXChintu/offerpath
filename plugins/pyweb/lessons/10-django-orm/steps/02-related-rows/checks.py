STACK = "django"
FILE = "jobs/queries.py"


def check(ctx, t):
    if not ctx.project():
        return
    m = ctx.load("job_list", "company_overview")
    if not m:
        return
    from jobs.models import Company, Job

    def seed(first, count):
        for n in range(first, first + count):
            c = Company.objects.create(name=f"Company {n}")
            Job.objects.bulk_create(
                Job(title=f"{'CBA'[k]} job {n}", company=c, is_open=(n + k) % 2 == 0) for k in range(n % 4)
            )

    seed(1, 10)
    jobs = [{"title": f"{'CBA'[k]} job {n}", "company": f"Company {n}"} for n in range(1, 11) for k in range(n % 4)]
    overview = [
        {"name": f"Company {n}", "open_jobs": sorted(f"{'CBA'[k]} job {n}" for k in range(n % 4) if (n + k) % 2 == 0)}
        for n in range(1, 11)
    ]
    with ctx.queries("job_list()") as sent:
        got = m.job_list()
    t.equal(got, jobs, "job_list() returns the same jobs")
    t.equal(len(sent.all), 1, "job_list() needs 1 query", f"It sent {len(sent.all)} queries for {len(jobs)} jobs.")
    with ctx.queries("company_overview()") as sent:
        got = m.company_overview()
    t.equal(got, overview, "company_overview() returns the same open jobs, in order")
    t.ok(1 <= len(sent.all) <= 2, "company_overview() needs 2 queries", f"It sent {len(sent.all)} queries for 10 companies.")
    seed(11, 20)
    with ctx.queries() as sent:
        m.company_overview()
    t.ok(1 <= len(sent.all) <= 2, "With 30 companies it is still 2", f"It sent {len(sent.all)} queries.")
