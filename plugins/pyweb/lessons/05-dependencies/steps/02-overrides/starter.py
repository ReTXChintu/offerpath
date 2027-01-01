from fastapi.testclient import TestClient

from main import app

# main.py also has get_now() and get_mailer(). The mailer has send(to, subject).
# Interview 1 is on 10 March 2027 at 09:00 UTC, for asha@example.test.
client = TestClient(app)


def test_reminder():
    res = client.post("/interviews/1/reminder")
    assert res.status_code == 200
