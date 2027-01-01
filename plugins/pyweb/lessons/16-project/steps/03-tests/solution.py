import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from db import Base, get_session, make_engine
from main import app

# POST /signup {"email", "password"}, then POST /token with the form fields username and password.
# /jobs: POST, GET (?status=, limit, offset). /jobs/{id}: GET, PATCH, DELETE.


@pytest.fixture
def client():
    engine = make_engine()
    Base.metadata.create_all(engine)

    def session():
        with Session(engine) as s:
            yield s

    app.dependency_overrides[get_session] = session
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def sign_in(client, name):
    account = {"username": f"{name}@example.test", "password": f"{name}-password"}
    client.post("/signup", json={"email": account["username"], "password": account["password"]})
    token = client.post("/token", data=account).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def add_job(client, headers, **fields):
    body = {"title": "Backend developer", "company": "Acme", **fields}
    res = client.post("/jobs", json=body, headers=headers)
    assert res.status_code == 201
    return res.json()["id"]


def test_every_route_needs_a_token(client):
    assert client.get("/jobs").status_code == 401
    assert client.post("/jobs", json={"title": "QA", "company": "Acme"}).status_code == 401
    assert client.get("/jobs/1").status_code == 401


def test_a_wrong_password_gets_no_token(client):
    sign_in(client, "asha")
    res = client.post("/token", data={"username": "asha@example.test", "password": "something else"})
    assert res.status_code == 401


def test_nobody_can_touch_my_job(client):
    asha, ravi = sign_in(client, "asha"), sign_in(client, "ravi")
    job = add_job(client, asha)
    assert client.get(f"/jobs/{job}", headers=ravi).status_code == 404
    assert client.patch(f"/jobs/{job}", json={"title": "Hacked"}, headers=ravi).status_code == 404
    assert client.delete(f"/jobs/{job}", headers=ravi).status_code == 404
    assert client.get("/jobs", headers=ravi).json() == {"total": 0, "items": []}
    assert client.get(f"/jobs/{job}", headers=asha).json()["title"] == "Backend developer"


def test_patch_keeps_what_was_not_sent(client):
    asha = sign_in(client, "asha")
    job = add_job(client, asha, salary=100)
    client.patch(f"/jobs/{job}", json={"status": "applied"}, headers=asha)
    assert client.get(f"/jobs/{job}", headers=asha).json() == {
        "id": job, "title": "Backend developer", "company": "Acme", "status": "applied", "salary": 100,
    }


def test_filter_and_total(client):
    asha = sign_in(client, "asha")
    for n in range(3):
        add_job(client, asha, title=f"Job {n}", status="applied")
    add_job(client, asha, title="Saved one")
    page = client.get("/jobs?status=applied&limit=2", headers=asha).json()
    assert page["total"] == 3
    assert [job["title"] for job in page["items"]] == ["Job 2", "Job 1"]
