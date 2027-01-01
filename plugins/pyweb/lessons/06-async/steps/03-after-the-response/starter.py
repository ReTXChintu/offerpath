from fastapi import FastAPI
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


@app.post("/applications", status_code=201)
def create_application(body: ApplicationIn):
    application = store.save(body.job_id, body.email)
    mailer.send(application["email"], application["job_id"])
    return application
