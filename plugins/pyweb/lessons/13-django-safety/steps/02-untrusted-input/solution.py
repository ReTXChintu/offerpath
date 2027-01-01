from django.shortcuts import redirect
from django.utils.html import format_html
from django.utils.http import url_has_allowed_host_and_scheme

from jobs.models import Job

# Job: title, owner_id.


def find_jobs(owner_id, text):
    return Job.objects.filter(owner_id=owner_id, title__icontains=text).order_by("id")


def job_link(job):
    return format_html('<a href="/jobs/{}/" title="{}">{}</a>', job.pk, job.title, job.title)


def after_login(request):
    target = request.GET.get("next", "/")
    if not url_has_allowed_host_and_scheme(target, allowed_hosts={request.get_host()}):
        target = "/"
    return redirect(target)
