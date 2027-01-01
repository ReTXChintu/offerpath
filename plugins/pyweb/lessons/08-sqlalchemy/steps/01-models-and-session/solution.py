from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from sqlalchemy import ForeignKey, String, UniqueConstraint, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, mapped_column, relationship

from db import Base, SessionDep

app = FastAPI()


class Company(Base):
    __tablename__ = "companies"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), unique=True)
    jobs: Mapped[list["Job"]] = relationship(back_populates="company")


class Job(Base):
    __tablename__ = "jobs"
    __table_args__ = (UniqueConstraint("company_id", "title"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(20), default="open")
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    company: Mapped["Company"] = relationship(back_populates="jobs")


class JobIn(BaseModel):
    title: str
    company_id: int


class JobOut(BaseModel):
    id: int
    title: str
    company_id: int
    status: str


@app.post("/jobs", status_code=201, response_model=JobOut)
def create_job(body: JobIn, session: SessionDep):
    if session.get(Company, body.company_id) is None:
        raise HTTPException(status_code=404, detail="Company not found")
    job = Job(title=body.title, company_id=body.company_id)
    session.add(job)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="This company already has a job with this title") from None
    return job


@app.get("/jobs", response_model=list[JobOut])
def list_jobs(session: SessionDep, status: str | None = None):
    query = select(Job).order_by(Job.id)
    if status is not None:
        query = query.where(Job.status == status)
    return session.scalars(query).all()


@app.get("/jobs/{job_id}", response_model=JobOut)
def get_job(job_id: int, session: SessionDep):
    job = session.get(Job, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
    return job
