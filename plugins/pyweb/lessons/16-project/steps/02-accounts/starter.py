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


class SignUp(BaseModel):
    email: str
    password: str


@router.post("/signup", status_code=201)
def sign_up(body: SignUp, session: SessionDep):
    user = User(email=body.email, password_hash=body.password)
    session.add(user)
    session.commit()
    return {"id": user.id, "email": user.email, "password_hash": user.password_hash}


@router.post("/token")
def log_in(form: Annotated[OAuth2PasswordRequestForm, Depends()], session: SessionDep):
    return {"access_token": form.username, "token_type": "bearer"}


def get_current_user(token: Annotated[str, Depends(bearer)], session: SessionDep) -> User:
    return session.scalar(select(User).where(User.email == token))


CurrentUser = Annotated[User, Depends(get_current_user)]
