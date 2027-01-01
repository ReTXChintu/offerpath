# ==== file: jobs/models.py ====
from django.db import models


class Job(models.Model):
    title = models.CharField(max_length=120)
    status = models.CharField(max_length=10, default="open")


# ==== file: config/urls.py ====
from django.urls import include, path

urlpatterns = [path("", include("jobs.urls"))]
