STACK = "django"
FILE = "jobs/views.py"
FILES = ["jobs/urls.py", "jobs/views.py"]


def check(ctx, t):
    if not ctx.project() or not ctx.load():
        return
    from django.urls import NoReverseMatch, reverse
    from jobs.models import Job

    Job.objects.create(title="Backend")
    Job.objects.create(title="QA", status="closed")
    for name, args, want in (("list", [], "/jobs/"), ("detail", [7], "/jobs/7/"), ("close", [7], "/jobs/7/close/")):
        try:
            t.equal(reverse(f"jobs:{name}", args=args), want, f"jobs:{name} is {want}")
        except NoReverseMatch:
            t.fail(f"jobs:{name} is {want}", f"There is no route named {name} with {len(args)} argument(s) in the namespace jobs.")
            return
    c = ctx.client()
    res = c.get("/jobs/")
    if t.status(res, 200, "GET /jobs/ answers"):
        t.equal(ctx.body(res), {"jobs": [{"id": 1, "title": "Backend"}, {"id": 2, "title": "QA"}]}, "It lists every job")
    t.equal(ctx.body(c.get("/jobs/?status=closed")), {"jobs": [{"id": 2, "title": "QA"}]}, "?status=closed filters")
    res = c.get("/jobs/1/")
    if t.status(res, 200, "GET /jobs/1/ answers"):
        t.equal(ctx.body(res), {"id": 1, "title": "Backend", "status": "open"}, "It shows the job")
    t.status(c.get("/jobs/99/"), 404, "An unknown job is a 404")
    t.status(c.get("/jobs/abc/"), 404, "/jobs/abc/ is a 404: the path doesn't match")

    t.status(c.get("/jobs/1/close/"), 405, "GET on close is a 405")
    t.equal(Job.objects.get(pk=1).status, "open", "And it changed nothing", "A link, or a browser that loads pages ahead, could close jobs.")
    res = c.post("/jobs/1/close/")
    if t.status(res, 302, "POST on close redirects"):
        t.equal(res["Location"], "/jobs/1/", "To the detail page")
    t.equal(Job.objects.get(pk=1).status, "closed", "The job is closed")
    t.status(c.post("/jobs/99/close/"), 404, "Closing an unknown job is a 404")
