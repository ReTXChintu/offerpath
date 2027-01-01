# ==== file: jobs/models.py ====
from django.db import models


class Application(models.Model):
    job = models.CharField(max_length=120)
    email = models.EmailField()
    confirmed_at = models.DateTimeField(null=True, blank=True)


# ==== file: jobs/mailer.py ====
SENT = []


def send(email, text):
    SENT.append((email, text))
