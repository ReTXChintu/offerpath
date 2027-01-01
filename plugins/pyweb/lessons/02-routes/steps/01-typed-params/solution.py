from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Query

app = FastAPI()

JOBS = [
    {"id": i, "title": f"Backend developer {i}", "status": ["open", "applied", "closed"][i % 3]}
    for i in range(1, 31)
]


@app.get("/jobs/{job_id}")
def get_job(job_id: int):
    job = next((job for job in JOBS if job["id"] == job_id), None)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.get("/jobs")
def list_jobs(
    status: Literal["open", "applied", "closed"] | None = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    found = [job for job in JOBS if status is None or job["status"] == status]
    return {"total": len(found), "items": found[offset : offset + limit]}
