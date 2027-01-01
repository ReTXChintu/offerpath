from datetime import UTC, datetime
from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

app = FastAPI()

USERS = {
    1: {
        "id": 1,
        "email": "asha@example.test",
        "name": "Asha",
        "created_at": datetime(2026, 11, 5, 9, 30, tzinfo=UTC),
        "password_hash": "scrypt$9f86d081",
        "is_banned": False,
    }
}


class UserIn(BaseModel):
    email: str
    name: str
    password: str


class UserOut(BaseModel):
    id: int
    email: str
    name: str
    created_at: datetime


@app.get("/users/{user_id}", response_model=UserOut)
def get_user(user_id: int) -> Any:
    if user_id not in USERS:
        raise HTTPException(status_code=404, detail="User not found")
    return USERS[user_id]


@app.get("/users", response_model=list[UserOut])
def list_users() -> Any:
    return list(USERS.values())


@app.post("/users", status_code=201, response_model=UserOut)
def create_user(body: UserIn) -> Any:
    user = {
        "id": len(USERS) + 1,
        "email": body.email,
        "name": body.name,
        "created_at": datetime.now(UTC),
        "password_hash": f"scrypt${hash(body.password):x}",
        "is_banned": False,
    }
    USERS[user["id"]] = user
    return user
