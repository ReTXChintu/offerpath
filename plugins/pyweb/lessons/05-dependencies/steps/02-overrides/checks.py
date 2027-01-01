STACK = "fulltest"
FILE = "test_reminders.py"
LIMIT = 20


def check(ctx, t):
    result = ctx.pytest()
    if not ctx.tests_pass(result):
        return
    t.ok(result.collected >= 3, "There are at least three tests", f"pytest found {result.collected}.")
    notice = lambda label, find, replace: ctx.notices(label, "main.py", find, replace)
    notice("They notice a reminder that is sent too early", "> timedelta(hours=24)", "> timedelta(hours=72)")
    notice("They notice when exactly 24 hours is left out", "> timedelta(hours=24)", ">= timedelta(hours=24)")
    notice("They notice a mail to the wrong person", 'mailer.send(interview["candidate"]', 'mailer.send(interview["recruiter"]')
    notice("They notice a mail that is never sent", "    mailer.send(", "    str(")
    notice("They notice an unknown interview that is not a 404", "status_code=404", "status_code=400")
