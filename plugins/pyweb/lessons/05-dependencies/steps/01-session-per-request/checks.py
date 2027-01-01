STACK = "fastapi"


def check(ctx, t):
    m = ctx.app("get_session")
    if not m:
        return
    import db

    c = ctx.client(m.app, raise_server_exceptions=False)

    def post(title):
        db.EVENTS.clear()
        res = c.post(f"/jobs?title={title}")
        return res, list(db.EVENTS)

    res, events = post("QA")
    if t.status(res, 201, "A good request is a 201"):
        t.equal(events, ["open", "commit", "close"], "The session is committed, then closed")
        t.equal(db.ROWS, [{"title": "QA"}], "The row is stored")
    res, events = post("duplicate")
    if t.status(res, 409, "The route's 409 reaches the client"):
        t.equal(ctx.body(res), {"detail": "You already saved this job"}, "With its own message")
    t.equal(events, ["open", "rollback", "close"], "After a 409: rolled back and closed",
            f"What happened to the session: {', '.join(events)}.")
    res, events = post("crash")
    t.status(res, 500, "A bug in the route is a 500")
    t.equal(events, ["open", "rollback", "close"], "After a crash: rolled back and closed",
            f"What happened to the session: {', '.join(events)}.")
    t.equal(db.ROWS, [{"title": "QA"}], "Nothing of the failed requests is stored")

    db.BROKEN = True
    res, events = post("lost")
    t.status(res, 500, "A commit that fails is a 500",
             "The client was told that it worked, and the row is gone. The commit ran after the response was sent.")
    t.ok(events and events[-1] == "close" and events.count("close") == 1, "And the session is closed",
         f"What happened to the session: {', '.join(events)}.")
