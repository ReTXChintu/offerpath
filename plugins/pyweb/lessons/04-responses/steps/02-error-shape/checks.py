import logging

STACK = "fastapi"


def check(ctx, t):
    logging.raiseExceptions = False
    logging.lastResort = logging.NullHandler()
    m = ctx.app()
    if not m:
        return
    # As in production: a crash is answered, not raised into the caller.
    c = ctx.client(m.app, raise_server_exceptions=False)
    apply = "/jobs/{}/applications".format

    def error(res, status, want, label):
        if not t.status(res, status, f"{label}: {status}"):
            return None
        got = ctx.body(res)
        inner = got.get("error") if isinstance(got, dict) else None
        if not isinstance(inner, dict) or set(got) != {"error"}:
            t.fail(f"{label}: the shared shape", f"Expected an object with one key, error, that holds code and message. Got {ctx.show(got)}.")
            return None
        t.equal({k: inner.get(k) for k in want}, want, f"{label}: code and message")
        return inner

    t.status(c.get("/jobs/1"), 200, "A good request still works")
    error(c.get("/jobs/9"), 404, {"code": "job_not_found", "message": "Job 9 was not found"}, "A missing job")
    error(c.post(apply(2), json={"email": "a@b.test"}), 409,
          {"code": "job_closed", "message": "Job 2 is closed"}, "A closed job")
    error(c.post(apply(1), json={}), 422, {"code": "validation_failed", "fields": ["email"]}, "A missing email")
    error(c.post(apply("abc"), json={}), 422,
          {"code": "validation_failed", "fields": ["email", "job_id"]}, "Two wrong fields")
    error(c.post(apply(1), json={"email": "a@b.com"}), 403,
          {"code": "http_error", "message": "Only test addresses can apply"}, "An HTTPException from a route")
    error(c.get("/nowhere"), 404, {"code": "http_error", "message": "Not Found"}, "An unknown path")
    error(c.delete("/jobs/1"), 405, {"code": "http_error", "message": "Method Not Allowed"}, "A wrong method")
    got = error(c.post(apply(1), json={"email": "crash@b.test"}), 500, {"code": "internal_error"}, "A crash")
    if got:
        message = str(got.get("message", ""))
        t.ok(message and "postgresql" not in message and "RuntimeError" not in str(got),
             "A crash gives nothing away", f"The client can read: {ctx.show(message)}")
