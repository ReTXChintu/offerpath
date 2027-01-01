from fastapi import FastAPI

import model

# model.stream(job_id) is an async generator of text. It can raise model.ModelError.
app = FastAPI()


@app.get("/jobs/{job_id}/summary")
async def summary(job_id: int):
    pieces = [piece async for piece in model.stream(job_id)]
    return {"text": "".join(pieces)}
