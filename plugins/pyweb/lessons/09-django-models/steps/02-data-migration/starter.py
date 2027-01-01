from django.db import migrations

# 0002 made the table Company(name, unique) and the optional Job.company.
# Job.company_name still has the old text. 0004 will remove it.


class Migration(migrations.Migration):
    dependencies = [("jobs", "0002_company")]
    operations = []
