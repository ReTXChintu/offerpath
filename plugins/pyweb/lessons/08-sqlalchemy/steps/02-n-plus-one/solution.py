from fastapi import FastAPI
from sqlalchemy import select
from sqlalchemy.orm import joinedload, selectinload

from db import SessionDep
from models import Company, Job

# Company.jobs is a list of jobs, Job.company is one company.
app = FastAPI()


@app.get("/companies")
def list_companies(session: SessionDep):
    companies = session.scalars(select(Company).options(selectinload(Company.jobs)).order_by(Company.id)).all()
    return [{"name": c.name, "jobs": [job.title for job in c.jobs]} for c in companies]


@app.get("/jobs")
def list_jobs(session: SessionDep):
    jobs = session.scalars(select(Job).options(joinedload(Job.company)).order_by(Job.id)).all()
    return [{"title": job.title, "company": job.company.name} for job in jobs]
