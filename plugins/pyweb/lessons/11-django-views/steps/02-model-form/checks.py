import re

STACK = "django"
FILE = "jobs/views.py"
FILES = ["jobs/forms.py", "jobs/views.py"]


def check(ctx, t):
    if not ctx.project() or not ctx.load("job_new") or not (forms := ctx.load("JobForm", file="jobs/forms.py")):
        return
    from django.contrib.auth.models import User
    from jobs.models import Job

    t.equal(sorted(forms.JobForm().fields), ["salary_max", "salary_min", "title"], "The form has three fields, and no owner",
            f"It has {', '.join(sorted(forms.JobForm().fields))}. Whoever fills in the form could create a job for somebody else.")

    def errors(**data):
        try:
            return sorted(forms.JobForm(data).errors)
        except Exception as err:
            return f"your code raised {ctx.describe(err)}"

    t.equal(errors(title="BACKEND DEVELOPER"), ["title"], "A title in capitals is an error on title")
    t.equal(errors(title="Backend developer", salary_min=20, salary_max=10), ["salary_max"], "A maximum below the minimum is an error on salary_max")
    t.equal(errors(title="Backend developer", salary_min=5, salary_max=0), ["salary_max"], "Also when the maximum is 0")
    t.equal(errors(title="Backend developer", salary_min="many", salary_max=10), ["salary_min"], "A salary that isn't a number is only one error")
    t.equal(errors(title="Backend developer", salary_max=10), [], "A maximum alone is fine")

    asha = User.objects.create_user("asha", password="x")
    ravi = User.objects.create_user("ravi", password="x")
    c = ctx.client()
    res = c.get("/jobs/new/")
    t.ok(res.status_code == 302 and res["Location"].startswith("/accounts/login/"), "A visitor is sent to the login page",
         f"The answer was a {res.status_code}{' to ' + res['Location'] if res.status_code == 302 else ''}.")
    c.inner.force_login(asha)
    res = c.get("/jobs/new/")
    if t.status(res, 200, "GET shows the form"):
        t.ok(b'name="title"' in res.content, "The page has the title field")
    res = c.post("/jobs/new/", {"title": "Backend developer", "salary_min": 30, "salary_max": 20})
    if t.status(res, 200, "An invalid POST shows the form again", "Some projects use 422 here, but this is the usual shape."):
        page = res.content.decode()
        t.ok('value="Backend developer"' in page and "errorlist" in page, "With what was typed, and the error",
             "The page has no error, or the title field is empty again. Show the same form object you validated.")
    t.equal(Job.objects.count(), 0, "Nothing is stored")
    res = c.post("/jobs/new/", {"title": "Backend developer", "salary_min": 20, "salary_max": 30, "owner": ravi.pk})
    if t.status(res, 302, "A valid POST redirects"):
        t.equal(res["Location"], "/jobs/", "To the list")
    job = Job.objects.first()
    t.equal((job.title, job.salary_min, job.salary_max) if job else None, ("Backend developer", 20, 30), "The job is stored")
    t.equal(job.owner.username if job else None, "asha", "The owner is the signed-in user, whatever the form says")

    strict = ctx.client(enforce_csrf_checks=True)
    strict.inner.force_login(asha)
    t.status(strict.post("/jobs/new/", {"title": "No token"}), 403, "Without the CSRF token, a POST is refused",
             "The view must not be exempt from the CSRF check.")
    token = re.search(r'name="csrfmiddlewaretoken" value="(\w+)"', strict.get("/jobs/new/").content.decode())
    res = strict.post("/jobs/new/", {"title": "With token", "csrfmiddlewaretoken": token[1] if token else ""})
    t.status(res, 302, "With the token from the page, it works")
