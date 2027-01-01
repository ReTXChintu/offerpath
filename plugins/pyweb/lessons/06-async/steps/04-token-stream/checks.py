import json

STACK = "fastapi"


def parse(text):
    """Server-sent events as [(name, data)]. Comments and retry lines are skipped."""
    out = []
    for block in text.replace("\r\n", "\n").split("\n\n"):
        name, data = "message", []
        for line in block.split("\n"):
            field, _, value = line.partition(":")
            value = value.removeprefix(" ")
            if field == "event":
                name = value
            elif field == "data":
                data.append(value)
        if data:
            try:
                out.append((name, json.loads("\n".join(data))))
            except ValueError:
                out.append((name, "\n".join(data)))
    return out


def check(ctx, t):
    m = ctx.app()
    if not m:
        return
    import model

    def get(job_id):
        model.LOG.clear()
        sent = {"text": ""}

        async def receive():
            import asyncio

            if not sent.get("asked"):
                sent["asked"] = True
                return {"type": "http.request", "body": b"", "more_body": False}
            await asyncio.sleep(30)  # the client stays connected

        async def send(event):
            if event["type"] == "http.response.start":
                sent["status"] = event["status"]
                sent["type"] = dict(event["headers"]).get(b"content-type", b"").decode()
            elif event.get("body"):
                sent["text"] += event["body"].decode()
                model.LOG.extend(["sent"] * event["body"].decode().count("event: token"))

        scope = {
            "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "GET",
            "path": f"/jobs/{job_id}/summary", "raw_path": b"", "query_string": b"", "scheme": "http",
            "root_path": "", "server": ("testserver", 80), "client": ("127.0.0.1", 1),
            "headers": [(b"host", b"testserver")],
        }
        try:
            ctx.settle(m.app(scope, receive, send))
        except model.ModelError:
            sent["raised"] = True
        return sent

    got = get(1)
    ctx.show_text(got["text"] or "(nothing was sent)")
    t.equal(got.get("status"), 200, "The stream starts with a 200")
    t.ok(got.get("type", "").startswith("text/event-stream"), "It is an event stream",
         f"The content type is {got.get('type')!r}, not text/event-stream.")
    events = parse(got["text"])
    t.equal([e for e in events if e[0] == "token"],
            [("token", {"text": x}) for x in ("A backend ", "role in ", "Pune, ", "hybrid.")],
            "One token event for each piece")
    t.equal(events[-1] if events else None, ("done", {"tokens": 4}), "Then done, with the number of tokens")
    t.equal(model.LOG, [x for n in range(1, 5) for x in (f"made {n}", "sent")],
            "Each piece goes out before the next one is made",
            f"The order was: {', '.join(model.LOG)}. The user would wait for the whole text.")
    got = get(13)
    t.ok(not got.get("raised") and got.get("status") == 200, "A model that fails halfway doesn't break the connection",
         "The ModelError came out of the route. Catch it around the loop.")
    t.equal(parse(got["text"]),
            [("token", {"text": "A backend "}), ("token", {"text": "role in "}), ("error", {"message": "The model stopped early"})],
            "The client gets the pieces so far, then an error event, and no done")
