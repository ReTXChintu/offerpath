STACK = "django"
FILE = "jobs/services.py"
FILES = ["jobs/tasks.py", "jobs/services.py"]


def check(ctx, t):
    if not ctx.project(TASKS={"default": {"BACKEND": "django.tasks.backends.dummy.DummyBackend"}}):
        return
    services = ctx.load("apply")
    if not services:
        return
    import sys

    from django.db import transaction
    from django.tasks import Task, default_task_backend
    from jobs import mailer
    from jobs.models import Application

    task = getattr(sys.modules.get("jobs.tasks") or ctx.load(file="jobs/tasks.py"), "send_confirmation", None)
    if not t.ok(isinstance(task, Task), "send_confirmation is a Django task", "It is still a plain function: decorate it."):
        return
    queue = default_task_backend.results

    application = services.apply("Backend", "asha@example.test")
    t.ok(isinstance(application, Application) and application.pk, "apply() stores the application and returns it")
    t.equal(mailer.SENT, [], "apply() doesn't send the mail itself")
    if not t.equal(len(queue), 1, "One job is in the queue", f"There are {len(queue)}."):
        return
    job = queue[0]
    given = [*job.args, *job.kwargs.values()]
    t.equal(given, [application.pk], "It carries the id, and nothing else")
    try:
        with transaction.atomic():
            services.apply("QA", "ravi@example.test")
            early = len(queue) - 1
            raise RuntimeError("the rest of the request failed")
    except RuntimeError:
        pass
    t.equal(early, 0, "Inside an outer transaction, nothing is queued yet", "A fast worker would look for a row that isn't committed.")
    t.equal(len(queue), 1, "After a rollback, no job is left behind")

    run = lambda *args, **kwargs: task.func(*args, **kwargs)
    run(*job.args, **job.kwargs)
    application.refresh_from_db()
    t.equal(mailer.SENT, [("asha@example.test", "We got your application for Backend")], "Running the job sends the mail")
    t.ok(application.confirmed_at is not None, "And sets confirmed_at")
    run(*job.args, **job.kwargs)
    t.equal(len(mailer.SENT), 1, "Running it again sends no second mail", "The queue delivers at least once: a job can come twice.")
    gone = services.apply("Data", "meera@example.test")
    Application.objects.filter(pk=gone.pk).delete()
    try:
        run(*queue[-1].args, **queue[-1].kwargs)
        t.equal(len(mailer.SENT), 1, "A deleted application is no error, and gets no mail")
    except Exception as err:
        t.fail("A deleted application is no error, and gets no mail", f"The task raised {ctx.describe(err)}.")
