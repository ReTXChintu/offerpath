from django.db import models


class Company(models.Model):
    name = models.CharField(max_length=80, unique=True)

    def __str__(self):
        return self.name


class Job(models.Model):
    title = models.CharField(max_length=120)
    company = models.ForeignKey(Company, on_delete=models.PROTECT)
    status = models.CharField(max_length=10)
    salary_min = models.PositiveIntegerField(null=True, blank=True)
    salary_max = models.PositiveIntegerField(null=True, blank=True)
