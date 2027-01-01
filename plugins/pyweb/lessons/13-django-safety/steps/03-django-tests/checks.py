STACK = "djangotest"
FILE = "jobs/tests.py"
LIMIT = 20


def check(ctx, t):
    if not ctx.project():
        return
    result = ctx.pytest()
    if not ctx.tests_pass(result):
        return
    t.ok(result.collected >= 4, "There are at least four tests", f"pytest found {result.collected}.")
    notice = lambda label, find, replace: ctx.notices(label, "jobs/views.py", find, replace)
    notice("They notice a list with everybody's applications", ".filter(user=request.user)", ".all()")
    notice("They notice a company name that is missing", '"company": a.company.name', '"company": ""')
    notice("They notice one query per row", '.select_related("company")', "")
    notice("They notice a list that is open to visitors", "@login_required\ndef application_list", "def application_list")
    notice("They notice that anyone can withdraw for anyone", "pk=application_id, user=request.user", "pk=application_id")
    notice("They notice a withdrawal that isn't saved", '    application.save(update_fields=["status"])\n', "")
