from fastapi import FastAPI, Request

app = FastAPI()

JOBS = [
    {"id": i, "title": f"Backend developer {i}", "status": ["open", "applied", "closed"][i % 3]}
    for i in range(1, 31)
]


@app.get("/jobs/{job_id}")
def get_job(request: Request):
    job_id = int(request.path_params["job_id"])
    job = next((job for job in JOBS if job["id"] == job_id), None)
    return job or {"error": "not found"}


@app.get("/jobs")
def list_jobs(request: Request):
    status = request.query_params.get("status")
    limit = int(request.query_params.get("limit", "20"))
    offset = int(request.query_params.get("offset", "0"))
    found = [job for job in JOBS if status is None or job["status"] == status]
    return {"total": len(found), "items": found[offset : offset + limit]}
