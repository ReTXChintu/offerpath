# ==== file: jobs/models.py ====
from django.db import models


class Company(models.Model):
    name = models.CharField(max_length=80)

    def __str__(self):
        return self.name


class Job(models.Model):
    title = models.CharField(max_length=120)
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="jobs")
    status = models.CharField(
        max_length=10, default="open", choices=[("open", "Open"), ("applied", "Applied"), ("closed", "Closed")]
    )
    views = models.PositiveIntegerField(default=0)

    def __str__(self):
        return self.title


# ==== file: config/urls.py ====
from django.contrib import admin
from django.urls import path

urlpatterns = [path("admin/", admin.site.urls)]
