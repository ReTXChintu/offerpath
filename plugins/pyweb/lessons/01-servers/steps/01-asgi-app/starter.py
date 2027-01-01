import json


async def app(scope, receive, send):
    # Node: http.createServer((req, res) => { ... })
    # Everything gets the same answer for now.
    body = json.dumps({"detail": "Not Found"}).encode()
    await send({
        "type": "http.response.start",
        "status": 404,
        "headers": [(b"content-type", b"application/json")],
    })
    await send({"type": "http.response.body", "body": body})
