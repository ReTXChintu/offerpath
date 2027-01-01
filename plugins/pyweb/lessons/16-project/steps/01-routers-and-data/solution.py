# ==== file: schemas.py ====
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

Status = Literal["saved", "applied", "interview", "offer", "rejected"]
Text = Annotated[str, Field(min_length=1, max_length=120)]
Salary = Annotated[int, Field(ge=0)]


class JobIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: Text
    company: Text
    status: Status = "saved"
    salary: Salary | None = None
    note: str | None = None


class JobPatch(BaseModel):
    """Every field can be left out. The defaults are never read (exclude_unset)."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: Text = ""
    company: Text = ""
    status: Status = "saved"
    salary: Salary | None = None
    note: str | None = None


class JobOut(BaseModel):
    id: int
    title: str
    company: str
    status: Status
    salary: int | None


class JobPage(BaseModel):
    total: int
    items: list[JobOut]

# ==== file: routers/jobs.py ====
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select

from auth import CurrentUser
from db import SessionDep
from models import Job
from schemas import JobIn, JobOut, JobPage, JobPatch, Status

router = APIRouter(prefix="/jobs", tags=["jobs"])


def get_my_job(job_id: int, user: CurrentUser, session: SessionDep) -> Job:
    job = session.scalar(select(Job).where(Job.id == job_id, Job.owner_id == user.id))
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


MyJob = Annotated[Job, Depends(get_my_job)]


@router.post("", status_code=201, response_model=JobOut)
def create_job(body: JobIn, user: CurrentUser, session: SessionDep):
    job = Job(owner_id=user.id, **body.model_dump())
    session.add(job)
    session.commit()
    return job


@router.get("", response_model=JobPage)
def list_jobs(
    user: CurrentUser,
    session: SessionDep,
    status: Status | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    mine = select(Job).where(Job.owner_id == user.id)
    if status is not None:
        mine = mine.where(Job.status == status)
    total = session.scalar(select(func.count()).select_from(mine.subquery()))
    items = session.scalars(mine.order_by(Job.id.desc()).limit(limit).offset(offset)).all()
    return {"total": total, "items": items}


@router.get("/{job_id}", response_model=JobOut)
def get_job(job: MyJob):
    return job


@router.patch("/{job_id}", response_model=JobOut)
def update_job(job: MyJob, body: JobPatch, session: SessionDep):
    for name, value in body.model_dump(exclude_unset=True).items():
        setattr(job, name, value)
    session.commit()
    return job


@router.delete("/{job_id}", status_code=204)
def delete_job(job: MyJob, session: SessionDep):
    session.delete(job)
    session.commit()

# ==== file: main.py ====
from fastapi import FastAPI

from routers import jobs

app = FastAPI(title="Job tracker")
app.include_router(jobs.router)
