from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

app = FastAPI()
JOBS = {
    1: {"id": 1, "title": "Backend developer", "salary": 100, "note": "Call Asha on Monday"},
    2: {"id": 2, "title": "Data engineer", "salary": 120, "note": None},
}


class JobPatch(BaseModel):
    # The defaults are never read: exclude_unset leaves them out.
    title: str = ""
    salary: int = 0
    note: str | None = None


@app.patch("/jobs/{job_id}")
def update_job(job_id: int, patch: JobPatch):
    if job_id not in JOBS:
        raise HTTPException(status_code=404, detail="Job not found")
    job = JOBS[job_id]
    job.update(patch.model_dump(exclude_unset=True))
    return job
