from django.db.models import Count, F, Q

from jobs.models import Company, Job

# Job: title, company, status (open, applied, closed), salary (may be None), views.
# Company: name, and .jobs as the way back.


def count_view(job_id):
    job = Job.objects.get(id=job_id)
    job.views += 1
    job.save()


def search(text, min_salary=None):
    return Job.objects.filter(title__contains=text)


def company_stats():
    return [
        {"name": c.name, "total": c.jobs.count(), "open": c.jobs.filter(status="open").count()}
        for c in Company.objects.all()
    ]
