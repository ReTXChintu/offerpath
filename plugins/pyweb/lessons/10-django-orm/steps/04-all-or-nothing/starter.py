from django.db import IntegrityError, transaction
from django.db.models import F

from jobs import mailer
from jobs.models import Booking, InterviewDay

# InterviewDay: slots (free ones). Booking: day, email (unique together).
# mailer.send_confirmation(email) sends at once.


class NoSlots(Exception):
    pass


class AlreadyBooked(Exception):
    pass


def book(day_id, email):
    day = InterviewDay.objects.get(pk=day_id)
    if day.slots < 1:
        raise NoSlots
    day.slots -= 1
    day.save()
    mailer.send_confirmation(email)
    return Booking.objects.create(day=day, email=email)
