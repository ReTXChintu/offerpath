from django.db.models import Prefetch

from jobs.models import Company, Job

# Job: title, company, is_open. Company: name, and .jobs as the way back.


def job_list():
    return [
        {"title": job.title, "company": job.company.name}
        for job in Job.objects.select_related("company").order_by("id")
    ]


def company_overview():
    open_jobs = Job.objects.filter(is_open=True).order_by("title")
    companies = Company.objects.order_by("id").prefetch_related(
        Prefetch("jobs", queryset=open_jobs, to_attr="open_jobs")
    )
    return [
        {"name": company.name, "open_jobs": [job.title for job in company.open_jobs]}
        for company in companies
    ]
