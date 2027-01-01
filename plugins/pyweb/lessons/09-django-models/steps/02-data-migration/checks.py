STACK = "django"
FILE = "jobs/migrations/0003_fill_company.py"
LIMIT = 15


def check(ctx, t):
    if not ctx.project(tables=False):
        return
    from django.db import IntegrityError, connection, migrations
    from django.db.migrations.executor import MigrationExecutor
    from django.db.migrations.exceptions import IrreversibleError

    def migrate(target):
        executor = MigrationExecutor(connection)
        executor.migrate([("jobs", target)])
        return MigrationExecutor(connection).loader.project_state([("jobs", target)]).apps

    apps = migrate("0002_company")
    Job = apps.get_model("jobs", "Job")
    names = {"Backend": "Acme", "QA": " Acme ", "Data": "Beta", "Mystery": "", "Blank": "   "}
    for title, company in names.items():
        Job.objects.create(title=title, company_name=company)
    try:
        after = migrate("0004_require_company")
    except IntegrityError as err:
        t.fail("The migrations run on a table with data", f"0004 found a job without a company: {err}. Fill every job in 0003.")
        return
    except (ImportError, AttributeError) as err:
        t.fail("The migrations run on a table with data", f"{ctx.describe(err)}. Get the models from apps, not from models.py.")
        return
    t.good("The migrations run on a table with data")
    Job, Company = after.get_model("jobs", "Job"), after.get_model("jobs", "Company")
    t.equal(sorted(Company.objects.values_list("name", flat=True)), ["Acme", "Beta", "Unknown"],
            "Each different name is one company, without spaces at its ends")
    got = dict(Job.objects.values_list("title", "company__name"))
    t.equal(got, {"Backend": "Acme", "QA": "Acme", "Data": "Beta", "Mystery": "Unknown", "Blank": "Unknown"},
            "Every job points to its company")

    try:
        before = migrate("0002_company")
    except IrreversibleError:
        t.fail("The migration can be reversed", "RunPython got no reverse function, so a release with this migration can't be rolled back.")
        return
    t.good("The migration can be reversed")
    got = dict(before.get_model("jobs", "Job").objects.values_list("title", "company_name"))
    t.equal(got, {"Backend": "Acme", "QA": "Acme", "Data": "Beta", "Mystery": "Unknown", "Blank": "Unknown"},
            "Going back restores the names")
