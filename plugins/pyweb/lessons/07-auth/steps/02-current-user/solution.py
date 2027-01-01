from typing import Annotated

import jwt
from fastapi import Depends, FastAPI, HTTPException
from fastapi.security import OAuth2PasswordBearer

from accounts import SECRET, User, find_user

app = FastAPI()
bearer = OAuth2PasswordBearer(tokenUrl="token")


def get_current_user(token: Annotated[str, Depends(bearer)]) -> User:
    refused = HTTPException(
        status_code=401,
        detail="Could not validate the token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        claims = jwt.decode(token, SECRET, algorithms=["HS256"], options={"require": ["exp", "sub"]})
    except jwt.InvalidTokenError:
        raise refused from None
    user = find_user(claims["sub"])
    if user is None or not user.active:
        raise refused
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


@app.get("/me")
def me(user: CurrentUser):
    return {"username": user.username, "role": user.role}
