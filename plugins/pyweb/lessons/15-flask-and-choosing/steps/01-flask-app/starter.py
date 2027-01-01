from flask import Blueprint, Flask, abort, current_app, request
from werkzeug.exceptions import HTTPException

app = Flask(__name__)
JOBS = {1: {"id": 1, "title": "Backend developer"}}


@app.get("/jobs/<job_id>")
def get_job(job_id):
    return JOBS[job_id]


@app.post("/jobs")
def create_job():
    job = {"id": len(JOBS) + 1, "title": request.get_json()["title"]}
    JOBS[job["id"]] = job
    return job


def create_app(jobs):
    return app
