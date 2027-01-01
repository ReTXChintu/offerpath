# ==== file: jobs/models.py ====
from django.db import models


class Company(models.Model):
    name = models.CharField(max_length=80)


class Job(models.Model):
    title = models.CharField(max_length=120)
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="jobs")
    status = models.CharField(max_length=10, default="open")  # open, applied, closed
    salary = models.PositiveIntegerField(null=True, blank=True)
    views = models.PositiveIntegerField(default=0)
