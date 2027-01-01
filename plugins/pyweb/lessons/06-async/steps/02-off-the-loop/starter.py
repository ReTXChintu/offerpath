import asyncio

from fastapi import FastAPI

from vendors import fetch_salary, fetch_score

# fetch_score(job_id) blocks. fetch_salary(job_id) is a coroutine function.
app = FastAPI()


@app.get("/score/{job_id}")
async def score(job_id: int):
    return {"score": fetch_score(job_id)}


@app.get("/salary/{job_id}")
def salary(job_id: int):
    return {"salary": asyncio.run(fetch_salary(job_id))}


@app.get("/report/{job_id}")
async def report(job_id: int):
    score = fetch_score(job_id)
    salary = await fetch_salary(job_id)
    return {"score": score, "salary": salary}
