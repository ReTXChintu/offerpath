# ==== file: store.py ====
import itertools

APPLICATIONS = {}
_ids = itertools.count(1)


def save(job_id: int, email: str) -> dict:
    row = {"id": next(_ids), "job_id": job_id, "email": email}
    APPLICATIONS[row["id"]] = row
    return dict(row)


def load(application_id: int) -> dict:
    """A fresh copy, as a new database session would give you."""
    return dict(APPLICATIONS[application_id])


# ==== file: mailer.py ====
class MailError(Exception):
    pass


SENT = []
LOG = []


def send(to: str, job_id: int) -> None:
    LOG.append("mail")
    if to.startswith("down"):
        raise MailError("the mail server doesn't answer")
    SENT.append((to, job_id))
