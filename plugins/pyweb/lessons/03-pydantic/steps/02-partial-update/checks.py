STACK = "fastapi"


def check(ctx, t):
    m = ctx.app("JobPatch")
    if not m:
        return
    c = ctx.client(m.app)
    first = {"id": 1, "title": "Backend developer", "salary": 100, "note": "Call Asha on Monday"}

    def patch(body, want, label, why=None):
        res = c.patch("/jobs/1", json=body)
        if t.status(res, 200, f"PATCH {body} works"):
            t.equal(ctx.body(res), want, label, why)

    patch({"salary": 110}, {**first, "salary": 110}, "Only the salary changed")
    patch({}, {**first, "salary": 110}, "An empty body changes nothing")
    patch({"salary": 0}, {**first, "salary": 0}, "A salary of 0 is stored",
          "0 counts as false in Python, so a plain if skips it.")
    patch({"note": None}, {**first, "salary": 0, "note": None}, "null clears the note",
          "The client sent null on purpose: that is a change too.")
    t.status(c.patch("/jobs/1", json={"title": None}), 422, "null for the title is a 422",
             "The title's type still allows None.")
    t.status(c.patch("/jobs/1", json={"salary": None}), 422, "null for the salary is a 422")
    res = c.patch("/jobs/1", json={"title": "Platform engineer", "note": "Sent"})
    if t.status(res, 200, "Two fields at once"):
        t.equal(ctx.body(res), {"id": 1, "title": "Platform engineer", "salary": 0, "note": "Sent"}, "Both changed")
    t.status(c.patch("/jobs/9", json={"salary": 1}), 404, "An unknown job is still a 404")
