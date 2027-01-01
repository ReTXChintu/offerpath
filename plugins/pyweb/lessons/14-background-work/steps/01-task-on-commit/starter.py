# ==== file: jobs/tasks.py ====
from django.tasks import task
from django.utils import timezone

from jobs import mailer
from jobs.models import Application

# Application: job, email, confirmed_at (empty at first).


def send_confirmation(application_id):
    pass

# ==== file: jobs/services.py ====
from django.db import transaction

from jobs import mailer
from jobs.models import Application
from jobs.tasks import send_confirmation


def apply(job, email):
    with transaction.atomic():
        application = Application.objects.create(job=job, email=email)
        mailer.send(application.email, f"We got your application for {application.job}")
    return application
