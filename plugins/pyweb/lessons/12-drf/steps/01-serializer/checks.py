STACK = "django"
FILE = "jobs/serializers.py"


def check(ctx, t):
    if not ctx.project() or not ctx.load("JobSerializer"):
        return
    from jobs.models import Company, Job

    acme = Company.objects.create(name="Acme")
    Job.objects.create(title="Backend", company=acme, salary_min=10, salary_max=20, internal_note="Pays late")
    c = ctx.api()
    res = c.get("/jobs/1/")
    if t.status(res, 200, "GET shows the job"):
        t.equal(ctx.body(res), {"id": 1, "title": "Backend", "company": acme.pk, "company_name": "Acme", "salary_min": 10,
                                "salary_max": 20, "status": "open"}, "With exactly the seven fields")
    res = c.post("/jobs/", {"title": "QA", "company": acme.pk, "status": "closed", "internal_note": "hi"}, format="json")
    if t.status(res, 201, "POST creates a job"):
        job = Job.objects.get(title="QA")
        t.equal((job.status, job.internal_note), ("open", ""), "A client can't set the status or the internal note")

    def refused(res, field, label):
        if t.status(res, 400, f"{label} is a 400"):
            body = ctx.body(res)
            t.equal(sorted(body) if isinstance(body, dict) else body, [field], f"{label}: the error is on {field}")

    post = lambda **data: c.post("/jobs/", {"title": "Dev", "company": acme.pk, **data}, format="json")
    refused(post(title="Python NINJA wanted"), "title", "A ninja")
    refused(post(title="Rockstar developer"), "title", "A rockstar")
    refused(post(salary_min=20, salary_max=10), "salary_max", "A maximum below the minimum")
    t.status(post(salary_max=10), 201, "A maximum alone is fine")
    refused(c.patch("/jobs/1/", {"salary_max": 5}, format="json"), "salary_max", "A PATCH of only the maximum, below the stored minimum")
    refused(c.patch("/jobs/1/", {"salary_min": 25}, format="json"), "salary_max", "A PATCH of only the minimum, above the stored maximum")
    t.status(c.patch("/jobs/1/", {"salary_min": None, "salary_max": 5}, format="json"), 200, "Clearing the minimum in the same PATCH is fine",
             "The client sent null for the minimum: that is its new value, so there is nothing to compare.")
    t.status(c.patch("/jobs/1/", {"title": "Backend developer"}, format="json"), 200, "A PATCH of the title alone is fine")
