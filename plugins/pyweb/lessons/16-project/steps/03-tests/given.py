# ==== file: db.py ====
from typing import Annotated

from fastapi import Depends
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session
from sqlalchemy.pool import StaticPool


def make_engine():
    """A new, empty in-memory database that all threads share."""
    return create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})


engine = make_engine()


class Base(DeclarativeBase):
    pass


def get_session():
    with Session(engine) as session:
        yield session


SessionDep = Annotated[Session, Depends(get_session)]


# ==== file: models.py ====
from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from db import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    password_hash: Mapped[str] = mapped_column(String(200), default="")


class Job(Base):
    __tablename__ = "jobs"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    company: Mapped[str] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(20), default="saved")
    salary: Mapped[int | None]
    note: Mapped[str | None]


# ==== file: routers/__init__.py ====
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

import auth
from routers import jobs

app = FastAPI(title="Job tracker")
app.include_router(auth.router)
app.include_router(jobs.router)


# ==== file: config.py ====
SECRET = "lab-signing-key-0123456789-0123456789"


# ==== file: passwords.py ====
"""Scrypt from the standard library, with a low cost to keep the checks fast."""

import hashlib
import secrets


def hash_password(password: str) -> str:
    salt = secrets.token_hex(8)
    return f"{salt}${hashlib.scrypt(password.encode(), salt=salt.encode(), n=16, r=1, p=1).hex()}"


def verify_password(password: str, password_hash: str) -> bool:
    salt, _, digest = password_hash.partition("$")
    again = hashlib.scrypt(password.encode(), salt=salt.encode(), n=16, r=1, p=1).hex()
    return secrets.compare_digest(again, digest)


DUMMY_HASH = hash_password("nobody has this password")


# ==== file: auth.py ====
from datetime import UTC, datetime, timedelta
from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from config import SECRET
from db import SessionDep
from models import User
from passwords import DUMMY_HASH, hash_password, verify_password

# User: id, email (unique), password_hash.
router = APIRouter(tags=["accounts"])
bearer = OAuth2PasswordBearer(tokenUrl="token")


def unauthorized(detail: str) -> HTTPException:
    return HTTPException(status_code=401, detail=detail, headers={"WWW-Authenticate": "Bearer"})


class SignUp(BaseModel):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+$", max_length=254)
    password: str = Field(min_length=8)

    @field_validator("email")
    @classmethod
    def one_form(cls, email: str) -> str:
        return email.lower()


class UserOut(BaseModel):
    id: int
    email: str


@router.post("/signup", status_code=201, response_model=UserOut)
def sign_up(body: SignUp, session: SessionDep):
    user = User(email=body.email, password_hash=hash_password(body.password))
    session.add(user)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="This email already has an account") from None
    return user


@router.post("/token")
def log_in(form: Annotated[OAuth2PasswordRequestForm, Depends()], session: SessionDep):
    user = session.scalar(select(User).where(User.email == form.username.lower()))
    right = verify_password(form.password, user.password_hash if user else DUMMY_HASH)
    if user is None or not right:
        raise unauthorized("Wrong email or password")
    claims = {"sub": str(user.id), "exp": datetime.now(UTC) + timedelta(minutes=30)}
    return {"access_token": jwt.encode(claims, SECRET, algorithm="HS256"), "token_type": "bearer"}


def get_current_user(token: Annotated[str, Depends(bearer)], session: SessionDep) -> User:
    try:
        claims = jwt.decode(token, SECRET, algorithms=["HS256"], options={"require": ["exp", "sub"]})
        user = session.get(User, int(claims["sub"]))
    except (jwt.InvalidTokenError, ValueError):
        raise unauthorized("Could not validate the token") from None
    if user is None:
        raise unauthorized("Could not validate the token")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
