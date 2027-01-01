# ==== file: main.py ====
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException

app = FastAPI()

INTERVIEWS = {
    1: {"at": datetime(2027, 3, 10, 9, 0, tzinfo=UTC), "candidate": "asha@example.test", "recruiter": "hr@example.test"}
}


class Mailer:
    def send(self, to: str, subject: str) -> None:
        raise RuntimeError("a real mail would go out here: replace the mailer in your tests")


def get_mailer() -> Mailer:
    return Mailer()


def get_now() -> datetime:
    return datetime.now(UTC)


@app.post("/interviews/{interview_id}/reminder")
def send_reminder(
    interview_id: int,
    now: Annotated[datetime, Depends(get_now)],
    mailer: Annotated[Mailer, Depends(get_mailer)],
):
    interview = INTERVIEWS.get(interview_id)
    if interview is None:
        raise HTTPException(status_code=404, detail="Interview not found")
    if interview["at"] - now > timedelta(hours=24):
        return {"sent": False}
    mailer.send(interview["candidate"], f"Your interview is at {interview['at']:%H:%M}")
    return {"sent": True}
