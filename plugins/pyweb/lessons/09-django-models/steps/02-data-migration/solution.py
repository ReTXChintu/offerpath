from django.db import migrations

# 0002 made the table Company(name, unique) and the optional Job.company.
# Job.company_name still has the old text. 0004 will remove it.


def fill_company(apps, schema_editor):
    Job = apps.get_model("jobs", "Job")
    Company = apps.get_model("jobs", "Company")
    for job in Job.objects.all():
        name = job.company_name.strip() or "Unknown"
        job.company, _ = Company.objects.get_or_create(name=name)
        job.save(update_fields=["company"])


def restore_name(apps, schema_editor):
    Job = apps.get_model("jobs", "Job")
    for job in Job.objects.select_related("company"):
        job.company_name = job.company.name if job.company else ""
        job.save(update_fields=["company_name"])


class Migration(migrations.Migration):
    dependencies = [("jobs", "0002_company")]
    operations = [migrations.RunPython(fill_company, restore_name)]
