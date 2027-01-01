STACK = "django"
FILE = "jobs/views.py"
FILES = ["jobs/urls.py", "jobs/views.py"]


def check(ctx, t):
    if not ctx.project() or not ctx.load("JobViewSet") or not ctx.load("urlpatterns", file="jobs/urls.py"):
        return
    from django.contrib.auth.models import User
    from jobs.models import Company, Job

    asha, ravi = User.objects.create_user("asha"), User.objects.create_user("ravi")
    acme = Company.objects.create(name="Acme")
    mine = Job.objects.create(title="Mine", company=acme, owner=asha)
    other = Job.objects.create(title="Ravi's", company=acme, owner=ravi)
    c = ctx.api()
    t.ok(c.get("/jobs/").status_code in (401, 403), "Without a login, the list is refused", "Anyone can read the list.")
    c.inner.force_authenticate(asha)
    res = c.get("/jobs/")
    if t.status(res, 200, "A signed-in user gets the list"):
        t.equal([j["title"] for j in ctx.body(res)], ["Mine"], "With only their own jobs")
    for method, data in (("get", None), ("patch", {"title": "Hacked"}), ("delete", None)):
        res = getattr(c, method)(f"/jobs/{other.pk}/", data, format="json") if data else getattr(c, method)(f"/jobs/{other.pk}/")
        t.status(res, 404, f"{method.upper()} on somebody else's job is a 404")
    t.ok(Job.objects.filter(pk=other.pk, title="Ravi's").exists(), "And their job is untouched")

    res = c.post("/jobs/", {"title": "New", "company": acme.pk, "owner": ravi.pk}, format="json")
    if t.status(res, 201, "POST creates a job"):
        t.equal(Job.objects.get(title="New").owner.username, "asha", "It belongs to the signed-in user, whatever the body says")
    res = c.post(f"/jobs/{mine.pk}/close/")
    if t.status(res, 200, "POST /jobs/<id>/close/ works"):
        t.equal((ctx.body(res) or {}).get("status"), "closed", "It returns the closed job")
        t.equal(Job.objects.get(pk=mine.pk).status, "closed", "And the job is stored as closed")
    t.status(c.post(f"/jobs/{other.pk}/close/"), 404, "Closing somebody else's job is a 404")
    t.equal(Job.objects.get(pk=other.pk).status, "open", "And it stays open")
    t.status(c.get(f"/jobs/{mine.pk}/close/"), 405, "GET on close is a 405")
    t.status(c.patch(f"/jobs/{mine.pk}/", {"title": "Mine 2"}, format="json"), 200, "You can change your own job")

    Job.objects.bulk_create(
        Job(title=f"Job {n}", company=Company.objects.create(name=f"C{n}"), owner=asha) for n in range(12))
    with ctx.queries("GET /jobs/ with 14 jobs") as sent:
        res = c.get("/jobs/")
    t.ok(res.status_code == 200 and len(sent.all) <= 2, "The list needs at most 2 queries", f"It sent {len(sent.all)} queries for 14 jobs.")
    t.status(c.delete(f"/jobs/{mine.pk}/"), 204, "You can delete your own job")
