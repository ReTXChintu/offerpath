import re

STACK = "django"
FILE = "jobs/admin.py"
LIMIT = 12


def check(ctx, t):
    if not ctx.project():  # the admin finds jobs/admin.py by itself
        return
    from django.contrib import admin
    from django.contrib.auth.models import User
    from django.core import checks
    from jobs.models import Company, Job

    if not t.ok(admin.site.is_registered(Job), "Job is in the admin", "The model isn't registered."):
        return
    found = [e.msg for e in checks.run_checks() if "admin" in str(e.id) and e.level >= checks.ERROR]
    if not t.ok(not found, "Django's own checks find no mistake", "; ".join(found)):
        return
    acme, beta = Company.objects.create(name="Acme"), Company.objects.create(name="Zebra Labs")
    dev = Job.objects.create(title="Backend developer", company=acme, views=7)
    qa = Job.objects.create(title="Tester", company=beta, status="applied")
    c = ctx.client()
    c.inner.force_login(User.objects.create_superuser("meera", password="x"))
    ctx._shown = 99  # the admin's pages are too long for the output panel

    def page(query=""):
        res = c.get(f"/admin/jobs/job/{query}")
        text = res.content.decode() if res.status_code == 200 else getattr(res, "lab_error", str(res.status_code))
        rows = re.findall(r"<tr>(?:(?!</tr>).)*?field-.*?</tr>", text, re.S)
        return text, [re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", r)).strip() for r in rows]

    text, rows = page()
    joined = " | ".join(rows)
    t.ok(all(w in joined for w in ("Backend developer", "Acme", "Open", "Tester", "Zebra Labs", "Applied")),
         "The list shows the title, the company and the status", f"The rows are: {joined or '(no columns yet)'}")
    _, rows = page("?status__exact=applied")
    t.ok("status__exact=applied" in text and len(rows) == 1 and "Tester" in rows[0], "It can be filtered by status",
         "The page has no filter for the status.")
    for word, want in (("backend", "Backend developer"), ("zebra", "Tester")):
        _, rows = page(f"?q={word}")
        t.ok(len(rows) == 1 and want in rows[0], f"Searching for {word} finds {want}",
             f"It found {len(rows)} rows. Is there a search over the title and the company's name?")

    url = f"/admin/jobs/job/{dev.pk}/change/"
    html = c.get(url).content.decode()
    t.ok("field-views" in html and 'name="views"' not in html, "views is shown on the edit page, but not as an input",
         "The edit page has an input for views." if 'name="views"' in html else "The edit page doesn't show views.")
    c.post(url, {"title": "Backend developer", "company": acme.pk, "status": "open", "views": 9000})
    dev.refresh_from_db()
    t.equal(dev.views, 7, "A posted value for views is ignored")

    res = c.post("/admin/jobs/job/", {"action": "close_jobs", "_selected_action": [qa.pk]})
    qa.refresh_from_db()
    dev.refresh_from_db()
    t.equal((qa.status, dev.status), ("closed", "open"), "close_jobs closes the chosen jobs, and only those",
            f"After the action the chosen job is {qa.status}, the other one {dev.status}.")
