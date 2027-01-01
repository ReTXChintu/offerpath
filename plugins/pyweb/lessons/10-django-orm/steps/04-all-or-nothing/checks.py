STACK = "django"
FILE = "jobs/services.py"


def check(ctx, t):
    if not ctx.project():
        return
    m = ctx.load("book", "NoSlots", "AlreadyBooked")
    if not m:
        return
    from django.db import IntegrityError, transaction
    from django.db.models import QuerySet
    from jobs import mailer
    from jobs.models import Booking, InterviewDay

    locks = []
    real = QuerySet.select_for_update

    def spy(self, *args, **kwargs):
        locks.append(self.model.__name__)
        return real(self, *args, **kwargs)

    QuerySet.select_for_update = spy
    day = InterviewDay.objects.create(slots=2)

    def state():
        day.refresh_from_db()
        return {"slots": day.slots, "bookings": day.bookings.count(), "mails": len(mailer.SENT)}

    def book(email):
        try:
            return m.book(day.pk, email)
        except m.NoSlots:
            return "NoSlots"
        except m.AlreadyBooked:
            return "AlreadyBooked"
        except IntegrityError:
            return "IntegrityError"

    with ctx.queries("book()") as sent:
        got = book("asha@example.test")
    t.ok(isinstance(got, Booking), "A booking works, and is returned", f"book() gave {got!r}.")
    t.equal(state(), {"slots": 1, "bookings": 1, "mails": 1}, "One slot less, one booking, one mail")
    computed = any('"slots" - 1' in s or '"slots" + -1' in s for s in sent.all if s.startswith("UPDATE"))
    t.ok("InterviewDay" in locks or computed, "Two requests at once can't take the same slot",
         "The day is read without a lock, and the new number is computed in Python: both requests would read the same slots.")

    t.equal(book("asha@example.test"), "AlreadyBooked", "The same email again raises AlreadyBooked")
    t.equal(state(), {"slots": 1, "bookings": 1, "mails": 1}, "The slot is not lost, and no mail went out")

    mailer.SENT.clear()
    try:
        with transaction.atomic():
            book("ravi@example.test")
            during = len(mailer.SENT)
            raise RuntimeError("something later in the request failed")
    except RuntimeError:
        pass
    t.equal(during, 0, "Inside an outer transaction, the mail waits for the commit")
    t.equal(state(), {"slots": 1, "bookings": 1, "mails": 0}, "When that is rolled back, there is no booking and no mail")

    book("ravi@example.test")
    t.equal(state(), {"slots": 0, "bookings": 2, "mails": 1}, "The last slot can be booked")
    t.equal(book("meera@example.test"), "NoSlots", "With no slot left it raises NoSlots")
    t.equal(state(), {"slots": 0, "bookings": 2, "mails": 1}, "And nothing changes")
