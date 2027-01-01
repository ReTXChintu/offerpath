import asyncio
import json

STACK = "plain"


async def call(app, method, path, chunks=(b"",)):
    """Drives the app the way Uvicorn does, and returns what it sent."""
    events = [
        {"type": "http.request", "body": c, **({"more_body": True} if i < len(chunks) - 1 else {})}
        for i, c in enumerate(chunks)
    ]
    sent = []

    async def receive():
        if events:
            return events.pop(0)
        return {"type": "http.disconnect"}

    async def send(event):
        sent.append(event)

    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method, "path": path,
        "raw_path": path.encode(), "query_string": b"", "headers": [(b"host", b"testserver")], "scheme": "http",
        "root_path": "", "server": ("testserver", 80), "client": ("127.0.0.1", 1),
    }
    await asyncio.wait_for(app(scope, receive, send), 2)
    return sent


def read(t, sent, label):
    starts = [e for e in sent if e.get("type") == "http.response.start"]
    if len(starts) != 1 or sent[0] is not starts[0]:
        t.fail(label, "The first event you send has to be http.response.start, once, with the status and the headers.")
        return None
    raw = b"".join(e.get("body", b"") for e in sent[1:])
    headers = {bytes(k).lower(): bytes(v) for k, v in starts[0].get("headers", [])}
    try:
        data = json.loads(raw)
    except ValueError:
        t.fail(label, f"The body is not JSON: {raw[:80]!r}")
        return None
    return starts[0]["status"], data, headers


def check(ctx, t):
    m = ctx.load("app")
    if not m:
        return

    def go(method, path, label, *chunks):
        sent = asyncio.run(call(m.app, method, path, chunks or (b"",)))
        got = read(t, sent, label)
        if got:
            ctx.show_json(f"{method} {path}", got[1], got[0])
        return got

    got = go("GET", "/health", "GET /health answers")
    if got:
        t.equal(got[:2], (200, {"status": "ok"}), "GET /health is a 200 with the status")
        t.ok(
            got[2].get(b"content-type", b"").startswith(b"application/json"),
            "The answer says it is JSON",
            f"Expected the header content-type: application/json, got {got[2].get(b'content-type')!r}.",
        )
    got = go("POST", "/echo", "POST /echo answers", b"hello")
    if got:
        t.equal(got[:2], (200, {"bytes": 5}), "POST /echo counts a small body")
    got = go("POST", "/echo", "POST /echo answers a large body", b"a" * 1000, b"b" * 1000, b"c" * 500)
    if got:
        t.equal(
            got[:2], (200, {"bytes": 2500}), "POST /echo counts a body that comes in three pieces",
            f"Expected 2500 bytes, got {got[1]}. Keep receiving until there is no more body.",
        )
    got = go("POST", "/echo", "POST /echo answers an empty body", b"")
    if got:
        t.equal(got[:2], (200, {"bytes": 0}), "An empty body is 0 bytes")
    got = go("GET", "/nope", "An unknown path answers")
    if got:
        t.equal(got[:2], (404, {"detail": "Not Found"}), "An unknown path is a 404")
    got = go("GET", "/echo", "GET /echo answers")
    if got:
        t.equal(got[0], 404, "GET /echo is a 404: the method counts too")
