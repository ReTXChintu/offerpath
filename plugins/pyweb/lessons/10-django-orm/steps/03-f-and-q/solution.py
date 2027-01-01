from django.db.models import Count, F, Q

from jobs.models import Company, Job

# Job: title, company, status (open, applied, closed), salary (may be None), views.
# Company: name, and .jobs as the way back.


def count_view(job_id):
    Job.objects.filter(id=job_id).update(views=F("views") + 1)


def search(text, min_salary=None):
    jobs = Job.objects.filter(Q(title__icontains=text) | Q(company__name__icontains=text))
    jobs = jobs.exclude(status="closed")
    if min_salary is not None:
        jobs = jobs.filter(salary__gte=min_salary)
    return jobs.order_by("title")


def company_stats():
    return list(
        Company.objects.annotate(
            total=Count("jobs"),
            open=Count("jobs", filter=Q(jobs__status="open")),
        )
        .order_by("name")
        .values("name", "total", "open")
    )
