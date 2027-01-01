import re

STACK = "fastapi"
FILES = ["main.py", "tracing.py"]


def check(ctx, t):
    m = ctx.app()
    if not m:
        return
    import tracing

    c = ctx.client(m.app)
    res = c.get("/jobs/1", headers={"X-Request-ID": "from-the-gateway"})
    if t.status(res, 200, "The route still answers"):
        t.equal(res.headers.get("x-request-id"), "from-the-gateway", "The caller's id comes back in the header")
        t.equal(tracing.LINES[:2], ["[from-the-gateway] loading job 1", "[from-the-gateway] loaded job 1"],
                "The log lines carry the caller's id")
    ids = [c.get("/jobs/1").headers.get("x-request-id") for _ in range(2)]
    t.ok(all(i and re.fullmatch(r"[0-9a-f]{8}-?([0-9a-f]{4}-?){3}[0-9a-f]{12}", i) for i in ids),
         "Without an id, the server makes a UUID", f"Got {ids}.")
    t.ok(ids[0] != ids[1], "Each request gets its own id", f"Both requests got {ids[0]}.")

    tracing.LINES.clear()
    out, _, _ = ctx.together(m.app, [f"/jobs/{n}" for n in range(1, 6)])
    by_job = {n: out[n - 1].headers.get("x-request-id") for n in range(1, 6)}
    wrong = [line for line in tracing.LINES if line.split("] ")[0][1:] != by_job[int(line.rsplit(" ", 1)[1])]]
    t.ok(not wrong and len(tracing.LINES) == 10, "Five requests at once don't mix up their ids",
         f"{len(wrong)} of {len(tracing.LINES)} lines carry another request's id.")
    tracing.LINES.clear()
    res = c.get("/companies/3", headers={"X-Request-ID": "thread"})
    t.equal(tracing.LINES, ["[thread] company 3"], "It also works in a def route, which runs in a thread")
