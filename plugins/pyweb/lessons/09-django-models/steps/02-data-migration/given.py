# ==== file: jobs/models.py ====
from django.db import models


class Company(models.Model):
    name = models.CharField(max_length=80, unique=True)


class Job(models.Model):
    title = models.CharField(max_length=120)
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="jobs")


# ==== file: jobs/migrations/__init__.py ====
# ==== file: jobs/migrations/0001_initial.py ====
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True
    dependencies = []
    operations = [
        migrations.CreateModel(
            name="Job",
            fields=[
                ("id", models.BigAutoField(primary_key=True)),
                ("title", models.CharField(max_length=120)),
                ("company_name", models.CharField(max_length=80, blank=True)),
            ],
        )
    ]


# ==== file: jobs/migrations/0002_company.py ====
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("jobs", "0001_initial")]
    operations = [
        migrations.CreateModel(
            name="Company",
            fields=[
                ("id", models.BigAutoField(primary_key=True)),
                ("name", models.CharField(max_length=80, unique=True)),
            ],
        ),
        migrations.AddField(
            model_name="job",
            name="company",
            field=models.ForeignKey(
                null=True, on_delete=django.db.models.deletion.CASCADE, related_name="jobs", to="jobs.company"
            ),
        ),
    ]


# ==== file: jobs/migrations/0004_require_company.py ====
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("jobs", "0003_fill_company")]
    operations = [
        migrations.AlterField(
            model_name="job",
            name="company",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.CASCADE, related_name="jobs", to="jobs.company"
            ),
        ),
        migrations.RemoveField(model_name="job", name="company_name"),
    ]
