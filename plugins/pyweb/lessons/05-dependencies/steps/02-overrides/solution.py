from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from main import app, get_mailer, get_now

# main.py also has get_now() and get_mailer(). The mailer has send(to, subject).
# Interview 1 is on 10 March 2027 at 09:00 UTC, for asha@example.test.
client = TestClient(app)
INTERVIEW = datetime(2027, 3, 10, 9, 0, tzinfo=UTC)


class FakeMailer:
    def __init__(self):
        self.sent_to = []

    def send(self, to, subject):
        self.sent_to.append(to)


@pytest.fixture
def mailer():
    fake = FakeMailer()
    app.dependency_overrides[get_mailer] = lambda: fake
    yield fake
    app.dependency_overrides.clear()


def remind(hours_before, interview_id=1):
    app.dependency_overrides[get_now] = lambda: INTERVIEW - timedelta(hours=hours_before)
    return client.post(f"/interviews/{interview_id}/reminder")


@pytest.mark.parametrize("hours_before", [1, 24])
def test_soon_sends_one_mail_to_the_candidate(mailer, hours_before):
    res = remind(hours_before)
    assert res.status_code == 200
    assert res.json() == {"sent": True}
    assert mailer.sent_to == ["asha@example.test"]


def test_later_sends_nothing(mailer):
    res = remind(hours_before=48)
    assert res.json() == {"sent": False}
    assert mailer.sent_to == []


def test_unknown_interview(mailer):
    res = remind(hours_before=1, interview_id=99)
    assert res.status_code == 404
    assert mailer.sent_to == []
