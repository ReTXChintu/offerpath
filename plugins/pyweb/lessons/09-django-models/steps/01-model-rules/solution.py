from django.db import models
from django.db.models import F, Q


class Company(models.Model):
    name = models.CharField(max_length=80, unique=True)

    def __str__(self):
        return self.name


class JobQuerySet(models.QuerySet):
    def still_open(self):
        return self.filter(status=Job.Status.OPEN)


class Job(models.Model):
    class Status(models.TextChoices):
        OPEN = "open", "Open"
        APPLIED = "applied", "Applied"
        CLOSED = "closed", "Closed"

    title = models.CharField(max_length=120)
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="jobs")
    status = models.CharField(max_length=10, choices=Status, default=Status.OPEN)
    salary_min = models.PositiveIntegerField(null=True, blank=True)
    salary_max = models.PositiveIntegerField(null=True, blank=True)

    objects = JobQuerySet.as_manager()

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.UniqueConstraint(fields=["company", "title"], name="one_title_per_company"),
            models.CheckConstraint(condition=Q(salary_max__gte=F("salary_min")), name="salary_range"),
        ]

    def __str__(self):
        return f"{self.title} at {self.company}"
