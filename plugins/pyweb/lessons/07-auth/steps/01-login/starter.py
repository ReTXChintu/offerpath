from datetime import UTC, datetime, timedelta
from typing import Annotated

import jwt
from fastapi import Depends, FastAPI, HTTPException
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel

import accounts
from accounts import DUMMY_HASH, SECRET, find_user

# accounts.verify_password(password, password_hash) returns True or False.
app = FastAPI()


class Login(BaseModel):
    username: str
    password: str


@app.post("/token")
def login(body: Login):
    user = find_user(body.username)
    if user is None:
        raise HTTPException(status_code=404, detail="No such user")
    if not accounts.verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Wrong password")
    return {"access_token": user.username}
