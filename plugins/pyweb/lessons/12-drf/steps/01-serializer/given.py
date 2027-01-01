# ==== file: jobs/models.py ====
from django.db import models


class Company(models.Model):
    name = models.CharField(max_length=80)


class Job(models.Model):
    title = models.CharField(max_length=120)
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="jobs")
    salary_min = models.PositiveIntegerField(null=True, blank=True)
    salary_max = models.PositiveIntegerField(null=True, blank=True)
    status = models.CharField(max_length=10, default="open")
    internal_note = models.TextField(blank=True)


# ==== file: jobs/views.py ====
from rest_framework import generics

from jobs.models import Job
from jobs.serializers import JobSerializer


class JobList(generics.ListCreateAPIView):
    queryset = Job.objects.select_related("company").order_by("id")
    serializer_class = JobSerializer


class JobDetail(generics.RetrieveUpdateAPIView):
    queryset = Job.objects.select_related("company")
    serializer_class = JobSerializer


# ==== file: config/urls.py ====
from django.urls import path

from jobs.views import JobDetail, JobList

urlpatterns = [path("jobs/", JobList.as_view()), path("jobs/<int:pk>/", JobDetail.as_view())]
