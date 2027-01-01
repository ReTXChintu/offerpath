import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException

import service

log = logging.getLogger("tracker")
app = FastAPI()


def problem(status: int, code: str, message: str, **more):
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message, **more}})


@app.exception_handler(service.JobNotFound)
def job_not_found(request: Request, exc: service.JobNotFound):
    return problem(404, "job_not_found", f"Job {exc.job_id} was not found")


@app.exception_handler(service.JobClosed)
def job_closed(request: Request, exc: service.JobClosed):
    return problem(409, "job_closed", f"Job {exc.job_id} is closed")


@app.exception_handler(RequestValidationError)
def invalid(request: Request, exc: RequestValidationError):
    fields = sorted({str(error["loc"][-1]) for error in exc.errors()})
    return problem(422, "validation_failed", "Some fields are not valid", fields=fields)


@app.exception_handler(HTTPException)  # Starlette's: FastAPI's own is a subclass of it
def http_error(request: Request, exc: HTTPException):
    return problem(exc.status_code, "http_error", str(exc.detail))


@app.exception_handler(Exception)
def crash(request: Request, exc: Exception):
    log.error("unhandled error on %s", request.url.path, exc_info=exc)
    return problem(500, "internal_error", "Something went wrong on our side")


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
