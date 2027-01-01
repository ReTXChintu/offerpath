STACK = "django"
FILE = "jobs/views.py"
FILES = ["jobs/urls.py", "jobs/views.py"]


def check(ctx, t):
    if not ctx.project() or not ctx.load("NoteViewSet") or not ctx.load("urlpatterns", file="jobs/urls.py"):
        return
    from django.contrib.auth.models import User
    from jobs.models import Note

    asha, ravi = User.objects.create_user("asha"), User.objects.create_user("ravi")
    for text, author, archived in (("one", asha, False), ("two", asha, False), ("old", asha, True), ("his", ravi, False)):
        Note.objects.create(text=text, author=author, archived=archived)
    c = ctx.api()
    t.ok(c.get("/notes/").status_code in (401, 403), "Without a login, the list is refused", "Anyone can read the list.")
    c.inner.force_authenticate(asha)
    texts = lambda: [n["text"] for n in c.get("/notes/").json()]
    t.equal(texts(), ["one", "two"], "The list has my notes, without the archived one")
    t.status(c.get("/notes/3/"), 200, "An archived note can still be read by its id")
    for method in ("get", "delete"):
        t.status(getattr(c, method)("/notes/4/"), 404, f"{method.upper()} on somebody else's note is a 404")
    t.status(c.patch("/notes/4/", {"text": "x"}, format="json"), 404, "So is a PATCH")
    res = c.post("/notes/", {"text": "new", "author": ravi.pk}, format="json")
    if t.status(res, 201, "POST creates a note"):
        t.equal(Note.objects.get(text="new").author.username, "asha", "It belongs to the signed-in user")
    res = c.post("/notes/1/archive/")
    if t.status(res, 204, "POST /notes/1/archive/ is a 204"):
        t.equal(res.content, b"", "With no body")
    t.equal(texts(), ["two", "new"], "The archived note is gone from the list")
    t.status(c.post("/notes/4/archive/"), 404, "Archiving somebody else's note is a 404")
    t.equal(Note.objects.get(pk=4).archived, False, "And it is not archived")
    t.status(c.delete("/notes/2/"), 204, "I can delete my own note")
