# ==== file: jobs/models.py ====
from django.conf import settings
from django.db import models


class Company(models.Model):
    name = models.CharField(max_length=80)


class Application(models.Model):
    job = models.CharField(max_length=120)
    company = models.ForeignKey(Company, on_delete=models.CASCADE)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="applications")
    status = models.CharField(max_length=10, default="sent")


# ==== file: jobs/views.py ====
from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect
from django.views.decorators.http import require_POST

from jobs.models import Application


@login_required
def application_list(request):
    rows = Application.objects.filter(user=request.user).select_related("company").order_by("id")
    return JsonResponse(
        {"applications": [{"job": a.job, "company": a.company.name, "status": a.status} for a in rows]}
    )


@require_POST
@login_required
def withdraw(request, application_id):
    application = get_object_or_404(Application, pk=application_id, user=request.user)
    application.status = "withdrawn"
    application.save(update_fields=["status"])
    return redirect("jobs:list")


# ==== file: jobs/urls.py ====
from django.urls import path

from jobs import views

app_name = "jobs"
urlpatterns = [
    path("applications/", views.application_list, name="list"),
    path("applications/<int:application_id>/withdraw/", views.withdraw, name="withdraw"),
]
# ==== file: config/urls.py ====
from django.http import HttpResponse
from django.urls import include, path

urlpatterns = [
    path("", include("jobs.urls")),
    path("accounts/login/", lambda request: HttpResponse("log in"), name="login"),
]
