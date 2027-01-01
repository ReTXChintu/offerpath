from fastapi import BackgroundTasks, FastAPI
from pydantic import BaseModel

import mailer
import store

# store.save(job_id, email) and store.load(application_id) return a dict.
# mailer.send(to, job_id) raises mailer.MailError when the server is down.
app = FastAPI()
FAILED_MAILS = []


class ApplicationIn(BaseModel):
    job_id: int
    email: str


def send_confirmation(application_id: int) -> None:
    application = store.load(application_id)
    try:
        mailer.send(application["email"], application["job_id"])
    except mailer.MailError:
        FAILED_MAILS.append(application_id)


@app.post("/applications", status_code=201)
def create_application(body: ApplicationIn, tasks: BackgroundTasks):
    application = store.save(body.job_id, body.email)
    tasks.add_task(send_confirmation, application["id"])
    return application
