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

    id: Mapped[int] = mapped_column(primary_key=True)
    company: Mapped["Company"] = relationship(back_populates="jobs")
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))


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
    raise HTTPException(status_code=501, detail="Not written yet")


@app.get("/jobs", response_model=list[JobOut])
def list_jobs(session: SessionDep, status: str | None = None):
    return []


@app.get("/jobs/{job_id}", response_model=JobOut)
def get_job(job_id: int, session: SessionDep):
    raise HTTPException(status_code=501, detail="Not written yet")
