# ==== file: jobs/models.py ====
from django.conf import settings
from django.db import models


class Company(models.Model):
    name = models.CharField(max_length=80)


class Job(models.Model):
    title = models.CharField(max_length=120)
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="jobs")
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="jobs")
    status = models.CharField(max_length=10, default="open")


# ==== file: jobs/serializers.py ====
from rest_framework import serializers

from jobs.models import Job


class JobSerializer(serializers.ModelSerializer):
    company_name = serializers.CharField(source="company.name", read_only=True)

    class Meta:
        model = Job
        fields = ["id", "title", "company", "company_name", "owner", "status"]
        read_only_fields = ["owner", "status"]


# ==== file: jobs/urls.py ====
from rest_framework.routers import DefaultRouter

from jobs.views import JobViewSet

router = DefaultRouter()
router.register("jobs", JobViewSet)
urlpatterns = router.urls


# ==== file: config/urls.py ====
from django.urls import include, path

urlpatterns = [path("", include("jobs.urls"))]
