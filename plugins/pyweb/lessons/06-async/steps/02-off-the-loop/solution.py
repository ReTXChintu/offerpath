import asyncio

from fastapi import FastAPI
from fastapi.concurrency import run_in_threadpool

from vendors import fetch_salary, fetch_score

# fetch_score(job_id) blocks. fetch_salary(job_id) is a coroutine function.
app = FastAPI()


@app.get("/score/{job_id}")
def score(job_id: int):
    return {"score": fetch_score(job_id)}


@app.get("/salary/{job_id}")
async def salary(job_id: int):
    return {"salary": await fetch_salary(job_id)}


@app.get("/report/{job_id}")
async def report(job_id: int):
    score, salary = await asyncio.gather(
        run_in_threadpool(fetch_score, job_id),
        fetch_salary(job_id),
    )
    return {"score": score, "salary": salary}
