STACK = "django"
FILE = "jobs/queries.py"


def check(ctx, t):
    if not ctx.project():
        return
    m = ctx.load("count_view", "search", "company_stats")
    if not m:
        return
    from jobs.models import Company, Job

    beta, acme, none = [Company.objects.create(name=n) for n in ("Beta Python Works", "Acme", "Nothing Yet")]
    add = lambda title, company, status="open", salary=None: Job.objects.create(
        title=title, company=company, status=status, salary=salary)
    dev = add("Python developer", acme, salary=100)
    add("Old python job", acme, "closed", 500)
    add("Accountant", beta, "applied", 80)
    add("Receptionist", acme, salary=300)
    add("Data engineer", beta)

    with ctx.queries("count_view(1)") as sent:
        m.count_view(dev.pk)
        m.count_view(dev.pk)
    dev.refresh_from_db()
    t.equal(dev.views, 2, "Two views are counted")
    t.equal((sent.count("UPDATE"), sent.count("SELECT")), (2, 0), "Each view is one UPDATE and no SELECT",
            f"Two calls sent {sent.count('SELECT')} SELECTs and {sent.count('UPDATE')} UPDATEs. Two requests at once would read the same number.")
    sets = [s.split(" SET ", 1)[1].split(" WHERE ")[0] for s in sent.all if s.startswith("UPDATE")]
    t.ok(sets and all(s.count(" = ") == 1 and '"views" + 1' in s for s in sets), "Only views is written, computed by the database",
         f"It wrote: SET {sets[0] if sets else '(nothing)'}")

    def find(*args, **kwargs):
        with ctx.queries() as sent:
            titles = [j.title for j in m.search(*args, **kwargs)]
        return titles, len(sent.all)

    titles, sent = find("python")
    t.equal(titles, ["Accountant", "Data engineer", "Python developer"],
            "search looks in the title or the company's name, skips closed jobs, and sorts")
    t.equal(sent, 1, "It needs one query")
    t.equal(find("PYTHON", min_salary=80)[0], ["Accountant", "Python developer"], "min_salary keeps 80 and more")
    t.equal(find("python", min_salary=0)[0], ["Accountant", "Python developer"], "min_salary=0 leaves out a job without a salary",
            "0 counts as false: compare with None.")
    t.equal(find("zebra")[0], [], "No match is an empty result")

    with ctx.queries("company_stats()") as sent:
        got = [dict(row) for row in m.company_stats()]
    t.equal(got, [{"name": "Acme", "total": 3, "open": 2}, {"name": "Beta Python Works", "total": 2, "open": 1},
                  {"name": "Nothing Yet", "total": 0, "open": 0}], "company_stats() counts per company, by name")
    t.equal(len(sent.all), 1, "It needs one query", f"It sent {len(sent.all)} queries for 3 companies.")
