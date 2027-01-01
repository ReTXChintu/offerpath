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
