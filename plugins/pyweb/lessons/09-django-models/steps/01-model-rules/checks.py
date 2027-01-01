STACK = "django"
FILE = "jobs/models.py"


def check(ctx, t):
    if not ctx.project():
        return
    from django.core.exceptions import ValidationError
    from django.db import IntegrityError, models, transaction
    from jobs.models import Company, Job

    acme, beta = Company.objects.create(name="Acme"), Company.objects.create(name="Beta")
    first = Job.objects.create(title="Backend developer", company=acme)
    t.equal((str(first.status), first.get_status_display() if hasattr(first, "get_status_display") else "-"), ("open", "Open"),
            "A new job is open, and shown as Open")
    t.equal([(str(k), str(v)) for k, v in Job._meta.get_field("status").choices or []],
            [("open", "Open"), ("applied", "Applied"), ("closed", "Closed")], "The three choices are declared")
    try:
        Job(title="x", company=beta, status="pending").full_clean()
        t.fail("Validation refuses another status", "full_clean() accepted the status pending.")
    except ValidationError as err:
        t.ok("status" in err.message_dict, "Validation refuses another status", f"It complained about {list(err.message_dict)}.")
    t.equal(str(first), "Backend developer at Acme", "str(job) names the job and the company")

    def refused(label, why, **fields):
        try:
            with transaction.atomic():
                Job.objects.create(**fields)
        except IntegrityError:
            t.good(label)
        else:
            t.fail(label, why)

    def allowed(label, **fields):
        try:
            with transaction.atomic():
                return t.ok(Job.objects.create(**fields).pk, label)
        except IntegrityError as err:
            t.fail(label, f"The database refused it: {err}")

    refused("The database refuses the same title at one company", "Two equal jobs were stored. This needs a constraint.",
            title="Backend developer", company=acme)
    allowed("Another company may use the title", title="Backend developer", company=beta)
    refused("The database refuses a maximum below the minimum", "20 to 10 was stored. This needs a constraint.",
            title="QA", company=acme, salary_min=20, salary_max=10)
    allowed("Equal salaries are fine", title="QA", company=acme, salary_min=10, salary_max=10)
    allowed("Only a minimum is fine", title="Data engineer", company=acme, salary_min=10)
    allowed("Only a maximum is fine", title="Closed one", company=acme, salary_max=10, status="closed")

    t.equal([j.title for j in Job.objects.all()], ["Closed one", "Data engineer", "QA", "Backend developer", "Backend developer"],
            "The newest job comes first")
    if not hasattr(Job.objects, "still_open"):
        t.fail("Job.objects.still_open() works", "The manager has no method still_open yet.")
    else:
        t.equal([j.title for j in Job.objects.still_open().filter(company=acme)], ["Data engineer", "QA", "Backend developer"],
                "still_open() filters, and can be chained")
        chained = Job.objects.filter(company=acme)
        t.ok(hasattr(chained, "still_open") and chained.still_open().count() == 3, "It also works after a filter",
             "Put the method on a QuerySet class, not only on a Manager.")
    if not hasattr(acme, "jobs"):
        t.fail("company.jobs lists its jobs", "A company has no attribute jobs. What is the way back called?")
    else:
        t.equal(acme.jobs.count(), 4, "company.jobs lists its jobs")
    try:
        acme.delete()
    except models.ProtectedError:
        t.fail("Deleting a company deletes its jobs", "The delete was refused, because the company still has jobs.")
    else:
        t.equal(Job.objects.count(), 1, "Deleting a company deletes its jobs")
