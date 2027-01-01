from datetime import UTC, datetime, timedelta
from typing import Annotated

import jwt
from fastapi import Depends, FastAPI, HTTPException
from fastapi.security import OAuth2PasswordRequestForm

import accounts
from accounts import DUMMY_HASH, SECRET, find_user

# accounts.verify_password(password, password_hash) returns True or False.
app = FastAPI()
TOKEN_LIFE = timedelta(minutes=15)


@app.post("/token")
def login(form: Annotated[OAuth2PasswordRequestForm, Depends()]):
    user = find_user(form.username)
    known_hash = user.password_hash if user else DUMMY_HASH
    right = accounts.verify_password(form.password, known_hash)
    if user is None or not right:
        raise HTTPException(
            status_code=401,
            detail="Wrong username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    claims = {"sub": user.username, "exp": datetime.now(UTC) + TOKEN_LIFE}
    return {"access_token": jwt.encode(claims, SECRET, algorithm="HS256"), "token_type": "bearer"}
