# ==== file: jobs/tasks.py ====
from django.tasks import task
from django.utils import timezone

from jobs import mailer
from jobs.models import Application

# Application: job, email, confirmed_at (empty at first).


@task
def send_confirmation(application_id):
    waiting = Application.objects.filter(pk=application_id, confirmed_at=None)
    application = waiting.first()
    # Only one worker can change the row from "empty" to a time.
    if application is None or not waiting.update(confirmed_at=timezone.now()):
        return
    mailer.send(application.email, f"We got your application for {application.job}")

# ==== file: jobs/services.py ====
from django.db import transaction

from jobs.models import Application
from jobs.tasks import send_confirmation


def apply(job, email):
    with transaction.atomic():
        application = Application.objects.create(job=job, email=email)
        transaction.on_commit(lambda: send_confirmation.enqueue(application.pk))
    return application
