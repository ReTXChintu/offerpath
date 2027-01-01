from flask import Blueprint, Flask, abort, current_app, request
from werkzeug.exceptions import HTTPException

jobs_api = Blueprint("jobs", __name__, url_prefix="/jobs")


@jobs_api.get("/<int:job_id>")
def get_job(job_id):
    job = current_app.config["JOBS"].get(job_id)
    if job is None:
        abort(404, "Job not found")
    return job


@jobs_api.post("")
def create_job():
    data = request.get_json()
    title = data.get("title") if isinstance(data, dict) else None
    if not isinstance(title, str) or not title.strip():
        abort(400, "title is required")
    jobs = current_app.config["JOBS"]
    job = {"id": max(jobs, default=0) + 1, "title": title.strip()}
    jobs[job["id"]] = job
    return job, 201


def error_as_json(error):
    return {"error": error.description}, error.code


def create_app(jobs):
    app = Flask(__name__)
    app.config["JOBS"] = jobs
    app.register_blueprint(jobs_api)
    app.register_error_handler(HTTPException, error_as_json)
    return app
