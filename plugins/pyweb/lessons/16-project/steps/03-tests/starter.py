import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from db import Base, get_session, make_engine
from main import app

# POST /signup {"email", "password"}, then POST /token with the form fields username and password.
# /jobs: POST, GET (?status=, limit, offset). /jobs/{id}: GET, PATCH, DELETE.


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def test_needs_a_token(client):
    assert client.get("/jobs").status_code == 401
