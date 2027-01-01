# ==== file: main.py ====
import asyncio
import uuid

from fastapi import FastAPI, Request

import tracing

app = FastAPI()


@app.middleware("http")
async def request_id(request: Request, call_next):
    rid = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    tracing.request_id.set(rid)
    response = await call_next(request)
    response.headers["X-Request-ID"] = rid
    return response


@app.get("/jobs/{job_id}")
async def get_job(job_id: int):
    tracing.log(f"loading job {job_id}")
    await asyncio.sleep(0.02)  # the database
    tracing.log(f"loaded job {job_id}")
    return {"id": job_id}


@app.get("/companies/{company_id}")
def get_company(company_id: int):
    tracing.log(f"company {company_id}")
    return {"id": company_id}


# ==== file: tracing.py ====
from contextvars import ContextVar

request_id: ContextVar[str] = ContextVar("request_id", default="-")
LINES = []


def log(message: str):
    line = f"[{request_id.get()}] {message}"
    LINES.append(line)
    print(line)
