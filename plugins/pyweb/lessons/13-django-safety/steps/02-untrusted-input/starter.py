from django.shortcuts import redirect
from django.utils.html import format_html
from django.utils.http import url_has_allowed_host_and_scheme
from django.utils.safestring import mark_safe

from jobs.models import Job

# Job: title, owner_id.


def find_jobs(owner_id, text):
    return Job.objects.raw(
        f"SELECT * FROM jobs_job WHERE owner_id = {owner_id} AND title LIKE '%%{text}%%' ORDER BY id"
    )


def job_link(job):
    return mark_safe(f'<a href="/jobs/{job.pk}/" title="{job.title}">{job.title}</a>')


def after_login(request):
    return redirect(request.GET.get("next", "/"))
