import json


async def answer(send, status, data):
    await send({
        "type": "http.response.start",
        "status": status,
        "headers": [(b"content-type", b"application/json")],
    })
    await send({"type": "http.response.body", "body": json.dumps(data).encode()})


async def app(scope, receive, send):
    route = (scope["method"], scope["path"])

    if route == ("GET", "/health"):
        await answer(send, 200, {"status": "ok"})
    elif route == ("POST", "/echo"):
        size = 0
        more = True
        while more:
            event = await receive()
            size += len(event.get("body", b""))
            more = event.get("more_body", False)
        await answer(send, 200, {"bytes": size})
    else:
        await answer(send, 404, {"detail": "Not Found"})
