from jobs.models import Company, Job

# Job: title, company, is_open. Company: name, and .jobs as the way back.


def job_list():
    return [
        {"title": job.title, "company": job.company.name}
        for job in Job.objects.order_by("id")
    ]


def company_overview():
    return [
        {
            "name": company.name,
            "open_jobs": [job.title for job in company.jobs.filter(is_open=True).order_by("title")],
        }
        for company in Company.objects.order_by("id")
    ]
