from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

import service

# service.py raises JobNotFound and JobClosed, both with a job_id.
app = FastAPI()


@app.exception_handler(service.JobNotFound)
def job_not_found(request: Request, exc: service.JobNotFound):
    return JSONResponse(status_code=404, content={"error": "not found"})


class Application(BaseModel):
    email: str


@app.get("/jobs/{job_id}")
def get_job(job_id: int):
    return service.find(job_id)


@app.post("/jobs/{job_id}/applications", status_code=201)
def apply(job_id: int, body: Application):
    if not body.email.endswith(".test"):
        raise HTTPException(status_code=403, detail="Only test addresses can apply")
    return service.apply(job_id, body.email)
