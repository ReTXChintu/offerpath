# ==== file: jobs/urls.py ====
from django.urls import path

from jobs import views

app_name = "jobs"
urlpatterns = [
    path("jobs/", views.job_list, name="list"),
    path("jobs/<int:job_id>/", views.job_detail, name="detail"),
    path("jobs/<int:job_id>/close/", views.job_close, name="close"),
]

# ==== file: jobs/views.py ====
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect
from django.views.decorators.http import require_GET, require_POST

from jobs.models import Job

# Job: title, status.


@require_GET
def job_list(request):
    jobs = Job.objects.order_by("id")
    status = request.GET.get("status")
    if status:
        jobs = jobs.filter(status=status)
    return JsonResponse({"jobs": list(jobs.values("id", "title"))})


@require_GET
def job_detail(request, job_id):
    job = get_object_or_404(Job, pk=job_id)
    return JsonResponse({"id": job.pk, "title": job.title, "status": job.status})


@require_POST
def job_close(request, job_id):
    job = get_object_or_404(Job, pk=job_id)
    job.status = "closed"
    job.save(update_fields=["status"])
    return redirect("jobs:detail", job_id=job.pk)
