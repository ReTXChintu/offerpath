STACK = "django"
FILE = "jobs/views.py"


def check(ctx, t):
    if not ctx.project():
        return
    m = ctx.load("JobViewSet", "REPORTS")
    if not m:
        return
    from django.contrib.auth.models import User
    from jobs.models import Company, Job

    asha, ravi = User.objects.create_user("asha"), User.objects.create_user("ravi")
    acme = Company.objects.create(name="Acme")
    Job.objects.create(title="Asha's", company=acme, owner=asha)
    Job.objects.create(title="Ravi's", company=acme, owner=ravi)
    anyone, a, r = ctx.api(), ctx.api(), ctx.api()
    a.inner.force_authenticate(asha)
    r.inner.force_authenticate(ravi)

    t.status(anyone.get("/jobs/"), 200, "Anyone can list the jobs")
    t.status(anyone.get("/jobs/1/"), 200, "Anyone can read a job")
    res = anyone.post("/jobs/", {"title": "X", "company": acme.pk}, format="json")
    t.ok(res.status_code in (401, 403), "Without a login, creating is a 401 or 403",
         f"The status is {res.status_code}{': ' + res.lab_error if hasattr(res, 'lab_error') else ''}.")
    t.ok(anyone.patch("/jobs/1/", {"title": "X"}, format="json").status_code in (401, 403), "So is changing a job")
    t.status(a.post("/jobs/", {"title": "New", "company": acme.pk}, format="json"), 201, "A signed-in user can create one")
    t.status(a.patch("/jobs/1/", {"title": "Changed"}, format="json"), 200, "The owner can change it")
    t.status(r.patch("/jobs/1/", {"title": "X"}, format="json"), 403, "Somebody else can't change it: a 403")
    t.status(r.delete("/jobs/1/"), 403, "And can't delete it")
    t.equal(Job.objects.filter(pk=1).values_list("title", flat=True).first(), "Changed", "The job is as its owner left it")

    t.ok(anyone.post("/jobs/1/report/").status_code in (401, 403), "Without a login, reporting is refused")
    m.REPORTS.clear()
    got = [r.post(f"/jobs/{pk}/report/").status_code for pk in (1, 1, 3, 1)]
    t.equal(got, [200, 200, 200, 429], "Three reports a minute work, also on other people's jobs. The fourth is a 429",
            f"The four answers were {got}.")
    t.equal(len(m.REPORTS), 3, "The fourth was not counted")
    t.status(a.post("/jobs/2/report/"), 200, "Another user has a limit of their own")
    t.ok(all(r.get("/jobs/").status_code == 200 for _ in range(6)), "Reading is not limited")
    t.status(r.patch("/jobs/2/", {"title": "Mine"}, format="json"), 200, "Nor is changing your own job")
    t.status(a.delete("/jobs/1/"), 204, "The owner can delete it")
