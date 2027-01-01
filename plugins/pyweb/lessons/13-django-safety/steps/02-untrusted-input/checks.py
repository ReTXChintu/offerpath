from html.parser import HTMLParser

STACK = "django"
FILE = "jobs/views.py"


class Links(HTMLParser):
    """What a browser would make of the HTML: the tags with their attributes, and the text."""

    def __init__(self, html):
        super().__init__()
        self.tags, self.text = [], ""
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        self.tags.append((tag, dict(attrs)))

    def handle_data(self, data):
        self.text += data


def check(ctx, t):
    if not ctx.project():
        return
    m = ctx.load("find_jobs", "job_link", "after_login")
    if not m:
        return
    from django.db import DatabaseError
    from django.template import Context, Template
    from django.test import RequestFactory
    from jobs.models import Job

    for title, owner in (("Backend developer", 1), ("QA at O'Brien's", 1), ("Secret offer", 2), ("backend lead", 1)):
        Job.objects.create(title=title, owner_id=owner)

    def find(text):
        try:
            return [j.title for j in m.find_jobs(1, text)]
        except DatabaseError as err:
            return f"a database error: {err}"

    t.equal(find("backend"), ["Backend developer", "backend lead"], "find_jobs finds the owner's jobs, in any case")
    t.equal(find("O'Brien"), ["QA at O'Brien's"], "A quote in the text is only a quote")
    t.equal(find("zzz' OR 1=1 --"), [], "An injected condition finds nothing", "The text became part of the SQL: it returned other rows.")
    t.equal(find("zzz' UNION SELECT id, title, owner_id FROM jobs_job --"), [], "An injected UNION finds nothing",
            "The text became part of the SQL: it returned other people's jobs.")

    for title in ("<script>alert(1)</script>", 'x" onmouseover="alert(1)', "R&D <b>lead</b>"):
        job = Job(pk=7, title=title)
        html = Template("{{ link }}").render(Context({"link": m.job_link(job)}))
        page = Links(html)
        t.equal((page.tags, page.text), ([("a", {"href": "/jobs/7/", "title": title})], title),
                f"The title {title} is shown as it was typed", f"In a template it becomes: {html}")

    def go(query):
        res = m.after_login(RequestFactory().get(f"/login/{query}"))
        return res.status_code, res["Location"]

    t.equal(go("?next=/jobs/7/"), (302, "/jobs/7/"), "next=/jobs/7/ goes there")
    t.equal(go(""), (302, "/"), "Without next it goes to /")
    for bad in ("https://evil.test/", "//evil.test/", "/\\evil.test", "javascript:alert(1)", ""):
        t.equal(go(f"?next={bad}"), (302, "/"), f"next={bad or '(empty)'} goes to /")
