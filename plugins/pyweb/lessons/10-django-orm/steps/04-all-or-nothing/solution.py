from django.db import IntegrityError, transaction

from jobs import mailer
from jobs.models import Booking, InterviewDay

# InterviewDay: slots (free ones). Booking: day, email (unique together).
# mailer.send_confirmation(email) sends at once.


class NoSlots(Exception):
    pass


class AlreadyBooked(Exception):
    pass


def book(day_id, email):
    try:
        with transaction.atomic():
            day = InterviewDay.objects.select_for_update().get(pk=day_id)
            if day.slots < 1:
                raise NoSlots
            day.slots -= 1
            day.save(update_fields=["slots"])
            booking = Booking.objects.create(day=day, email=email)
            transaction.on_commit(lambda: mailer.send_confirmation(email))
    except IntegrityError:
        raise AlreadyBooked from None
    return booking
