from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI()
JOBS = []


class JobIn(BaseModel):
    title: str


@app.post("/jobs", status_code=201)
def create_job(body: JobIn):
    job = {"id": len(JOBS) + 1, **body.model_dump()}
    JOBS.append(job)
    return job
