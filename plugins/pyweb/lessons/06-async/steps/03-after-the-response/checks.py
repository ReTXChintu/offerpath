import json

STACK = "fastapi"


def check(ctx, t):
    m = ctx.app("FAILED_MAILS")
    if not m:
        return
    import mailer
    import store

    loads = []
    real_load = store.load
    store.load = lambda application_id: loads.append(application_id) or real_load(application_id)

    def post(email):
        """One request at the ASGI level, to see what was sent first."""
        mailer.LOG.clear()
        sent = {"body": b""}
        body = json.dumps({"job_id": 7, "email": email}).encode()
        inbox = [{"type": "http.request", "body": body, "more_body": False}]

        async def receive():
            return inbox.pop(0) if inbox else {"type": "http.disconnect"}

        async def send(event):
            if event["type"] == "http.response.start":
                sent["status"] = event["status"]
            elif event["type"] == "http.response.body":
                sent["body"] += event.get("body", b"")
                if not event.get("more_body"):
                    mailer.LOG.append("response")

        scope = {
            "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "POST",
            "path": "/applications", "raw_path": b"/applications", "query_string": b"", "scheme": "http",
            "root_path": "", "server": ("testserver", 80), "client": ("127.0.0.1", 1),
            "headers": [(b"host", b"testserver"), (b"content-type", b"application/json"),
                        (b"content-length", str(len(body)).encode())],
        }
        try:
            ctx.settle(m.app(scope, receive, send))
        except Exception as err:
            sent["raised"] = ctx.describe(err)
        return sent

    got = post("asha@example.test")
    t.equal(got.get("status"), 201, "The application is a 201", got.get("raised") and f"Your code raised {got['raised']}")
    t.equal(json.loads(got["body"] or b"null"), {"id": 1, "job_id": 7, "email": "asha@example.test"}, "With the same body as before")
    t.equal(mailer.LOG, ["response", "mail"], "The client gets its answer before the mail is sent",
            f"The order was: {', then '.join(mailer.LOG) or 'nothing'}.")
    t.equal(mailer.SENT, [("asha@example.test", 7)], "The mail is sent, to the right address")
    t.ok(not got.get("raised"), "The background work runs without an error", f"After the response, your code raised {got.get('raised')}.")
    t.equal(loads, [1], "The background function loads the application by its id",
            "Pass the id and call store.load in the background function: the request's own data may be stale or closed by then.")

    got = post("down@example.test")
    t.equal(got.get("status"), 201, "A mail server that is down doesn't change the answer")
    t.ok(not got.get("raised"), "The error is dealt with, not thrown at the server",
         f"The error came out of the background task: {got.get('raised')}. Catch it there.")
    t.equal(m.FAILED_MAILS, [2], "The failed mail is noted in FAILED_MAILS")
