# ==== file: schemas.py ====
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

Status = Literal["saved", "applied", "interview", "offer", "rejected"]


class JobIn(BaseModel):
    title: str
    company: str


class JobOut(BaseModel):
    id: int
    title: str

# ==== file: routers/jobs.py ====
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select

from auth import CurrentUser
from db import SessionDep
from models import Job
from schemas import JobIn, JobOut, Status

# CurrentUser has an id. Job: id, owner_id, title, company, status, salary, note.
router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.post("", status_code=201, response_model=JobOut)
def create_job(body: JobIn, user: CurrentUser, session: SessionDep):
    job = Job(owner_id=user.id, **body.model_dump())
    session.add(job)
    session.commit()
    return job


@router.get("/{job_id}", response_model=JobOut)
def get_job(job_id: int, session: SessionDep):
    return session.get(Job, job_id)

# ==== file: main.py ====
from fastapi import FastAPI

app = FastAPI(title="Job tracker")
