STACK = "fastapi"


def check(ctx, t):
    m = ctx.app("COMPANIES")
    if not m:
        return
    c = ctx.client(m.app)

    def names(query, want, label):
        res = c.get(f"/companies{query}")
        if t.status(res, 200, f"GET /companies{query} answers"):
            t.equal([x["name"] for x in ctx.body(res)], want, label)

    names("", ["Acme", "Beta", "Zebra Labs"], "All companies, by name")
    names("?sort=size", ["Zebra Labs", "Beta", "Acme"], "By size, the largest first")
    names("?remote=true", ["Acme", "Beta"], "remote=true keeps the remote ones")
    names("?remote=false", ["Zebra Labs"], "remote=false keeps the others")
    names("?min_size=120&sort=size", ["Zebra Labs", "Beta"], "min_size includes its own value")
    for bad in ("sort=slug", "remote=maybe", "min_size=-1", "min_size=big"):
        t.status(c.get(f"/companies?{bad}"), 422, f"{bad} is a 422")
    t.status(c.get("/companies/zebra-labs"), 200, "A slug finds its company")
    res = c.get("/companies/nobody")
    if t.status(res, 404, "An unknown slug is a 404"):
        t.equal(ctx.body(res), {"detail": "Company not found"}, "It says what is missing")
    t.status(c.get("/companies/Acme!"), 422, "A slug with other characters is a 422")
