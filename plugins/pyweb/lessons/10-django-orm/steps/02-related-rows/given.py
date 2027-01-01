# ==== file: jobs/models.py ====
from django.db import models


class Company(models.Model):
    name = models.CharField(max_length=80)


class Job(models.Model):
    title = models.CharField(max_length=120)
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="jobs")
    is_open = models.BooleanField(default=True)
