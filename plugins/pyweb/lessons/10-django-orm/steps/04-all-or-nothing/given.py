# ==== file: jobs/models.py ====
from django.db import models


class InterviewDay(models.Model):
    slots = models.IntegerField()


class Booking(models.Model):
    day = models.ForeignKey(InterviewDay, on_delete=models.CASCADE, related_name="bookings")
    email = models.EmailField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=["day", "email"], name="one_booking_per_day")]


# ==== file: jobs/mailer.py ====
SENT = []


def send_confirmation(email):
    SENT.append(email)
