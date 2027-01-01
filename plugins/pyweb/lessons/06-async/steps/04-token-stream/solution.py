from collections.abc import AsyncIterable

from fastapi import FastAPI
from fastapi.sse import EventSourceResponse, ServerSentEvent

import model

# model.stream(job_id) is an async generator of text. It can raise model.ModelError.
app = FastAPI()


@app.get("/jobs/{job_id}/summary", response_class=EventSourceResponse)
async def summary(job_id: int) -> AsyncIterable[ServerSentEvent]:
    tokens = 0
    try:
        async for piece in model.stream(job_id):
            tokens += 1
            yield ServerSentEvent(event="token", data={"text": piece})
    except model.ModelError:
        yield ServerSentEvent(event="error", data={"message": "The model stopped early"})
    else:
        yield ServerSentEvent(event="done", data={"tokens": tokens})
