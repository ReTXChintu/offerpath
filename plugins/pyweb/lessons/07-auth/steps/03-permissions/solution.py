from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.security import OAuth2PasswordBearer

from accounts import SECRET, USERS, User, find_user

app = FastAPI()
bearer = OAuth2PasswordBearer(tokenUrl="token")

APPLICATIONS = {
    1: {"id": 1, "owner": "asha", "job": "Backend developer"},
    2: {"id": 2, "owner": "ravi", "job": "Data engineer"},
}


def get_current_user(token: Annotated[str, Depends(bearer)]) -> User:
    refused = HTTPException(401, "Could not validate the token", headers={"WWW-Authenticate": "Bearer"})
    try:
        claims = jwt.decode(token, SECRET, algorithms=["HS256"], options={"require": ["exp", "sub"]})
    except jwt.InvalidTokenError:
        raise refused from None
    user = find_user(claims["sub"])
    if user is None or not user.active:
        raise refused
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_role(role: str):
    def check(user: CurrentUser) -> User:
        if user.role != role:
            raise HTTPException(status_code=403, detail="You may not do this")
        return user

    return check


@app.get("/applications/{application_id}")
def get_application(application_id: int, user: CurrentUser):
    application = APPLICATIONS.get(application_id)
    mine = application is not None and application["owner"] == user.username
    if application is None or not (mine or user.role == "admin"):
        raise HTTPException(status_code=404, detail="Application not found")
    return application


admin = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_role("admin"))])


@admin.get("/users")
def list_users():
    return sorted(USERS)


@admin.delete("/applications/{application_id}", status_code=204)
def delete_application(application_id: int):
    APPLICATIONS.pop(application_id, None)


app.include_router(admin)
