STACK = "django"
FILE = "jobs/queries.py"


def check(ctx, t):
    if not ctx.project():
        return
    m = ctx.load("feed")
    if not m:
        return
    from jobs.models import Author, Post, Tag

    tags = [Tag.objects.create(name=n, public=p) for n, p in (("python", True), ("internal", False), ("django", True))]
    want = []
    for n in range(8):
        author = Author.objects.create(name=f"Author {n}")
        post = Post.objects.create(title=f"Post {n}", author=author, published=n != 3)
        chosen = tags[: n % 4]
        post.tags.set(chosen)
        if n != 3:
            want.insert(0, {"title": f"Post {n}", "author": f"Author {n}", "tags": sorted(x.name for x in chosen if x.public)})
    with ctx.queries("feed()") as sent:
        got = m.feed()
    t.equal(got, want, "The feed is the same as before")
    t.ok(1 <= len(sent.all) <= 2, "It needs 2 queries", f"It sent {len(sent.all)} queries for {len(want)} posts.")
