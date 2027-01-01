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


# ==== file: auth.py ====
"""For this step only: whoever sends X-User-Id is that user."""

from typing import Annotated

from fastapi import Depends, Header, HTTPException

from db import SessionDep
from models import User


def get_current_user(session: SessionDep, x_user_id: Annotated[int | None, Header()] = None) -> User:
    user = session.get(User, x_user_id) if x_user_id else None
    if user is None:
        raise HTTPException(status_code=401, detail="Who are you?")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


# ==== file: routers/__init__.py ====
