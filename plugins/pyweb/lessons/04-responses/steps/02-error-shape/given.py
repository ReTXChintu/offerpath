# ==== file: service.py ====
JOBS = {1: {"id": 1, "title": "Backend developer", "open": True}, 2: {"id": 2, "title": "QA", "open": False}}


class JobNotFound(Exception):
    def __init__(self, job_id: int):
        self.job_id = job_id


class JobClosed(Exception):
    def __init__(self, job_id: int):
        self.job_id = job_id


def find(job_id: int) -> dict:
    if job_id not in JOBS:
        raise JobNotFound(job_id)
    return JOBS[job_id]


def apply(job_id: int, email: str) -> dict:
    job = find(job_id)
    if not job["open"]:
        raise JobClosed(job_id)
    if email.startswith("crash"):
        raise RuntimeError("could not connect to postgresql://tracker:hunter2@10.0.0.5/tracker")
    return {"job_id": job_id, "email": email}
