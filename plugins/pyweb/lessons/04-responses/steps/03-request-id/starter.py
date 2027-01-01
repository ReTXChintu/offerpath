# ==== file: main.py ====
import asyncio

from fastapi import FastAPI, Request

import tracing

app = FastAPI()


@app.middleware("http")
async def request_id(request: Request, call_next):
    tracing.request_id = "1"
    return await call_next(request)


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
request_id = "-"
LINES = []


def log(message: str):
    line = f"[{request_id}] {message}"
    LINES.append(line)
    print(line)
