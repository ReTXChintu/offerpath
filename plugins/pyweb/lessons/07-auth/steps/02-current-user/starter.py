from typing import Annotated

import jwt
from fastapi import Depends, FastAPI, HTTPException
from fastapi.security import OAuth2PasswordBearer

from accounts import SECRET, User, find_user

app = FastAPI()
bearer = OAuth2PasswordBearer(tokenUrl="token")


def get_current_user(token: Annotated[str, Depends(bearer)]) -> User:
    claims = jwt.decode(token, options={"verify_signature": False})
    return find_user(claims["sub"])


CurrentUser = Annotated[User, Depends(get_current_user)]


@app.get("/me")
def me(user: CurrentUser):
    return {"username": user.username, "role": user.role}
