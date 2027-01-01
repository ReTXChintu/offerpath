# ==== file: jobs/urls.py ====
from django.urls import path

from jobs import views

app_name = "jobs"
urlpatterns = [
    path("jobs/", views.job_list, name="list"),
]

# ==== file: jobs/views.py ====
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect
from django.views.decorators.http import require_GET, require_POST

from jobs.models import Job

# Job: title, status.


def job_list(request):
    return JsonResponse({"jobs": []})


def job_detail(request, job_id):
    job = Job.objects.get(pk=job_id)
    return JsonResponse({"id": job.pk})


def job_close(request, job_id):
    Job.objects.filter(pk=job_id).update(status="closed")
    return redirect("/jobs/")
