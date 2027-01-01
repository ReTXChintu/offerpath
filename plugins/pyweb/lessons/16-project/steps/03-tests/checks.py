STACK = "fulltest"
FILE = "tests/test_api.py"
LIMIT = 40


def check(ctx, t):
    again = ctx.pytest("tests/test_api.py", "tests/test_api.py", args=["--keep-duplicates"])
    result = again if again.ok else ctx.pytest()
    if not ctx.tests_pass(result):
        return
    found = len({r["name"] for r in result.tests})
    t.ok(found >= 4, "There are at least four tests", f"pytest found {found}.")
    bad = again.first_failure()
    t.ok(again.ok, "They pass twice in a row", f"The second time {bad['name'] if bad else 'pytest'} fails: {bad['message'] if bad else again.output[-200:]}. Something was left behind by the first run.")

    notice = lambda label, file, find, replace: ctx.notices(label, file, find, replace)
    jobs = "routers/jobs.py"
    notice("They notice a job that anyone can open", jobs, "Job.id == job_id, Job.owner_id == user.id", "Job.id == job_id")
    notice("They notice a list with everybody's jobs", jobs, "mine = select(Job).where(Job.owner_id == user.id)", "mine = select(Job)")
    notice("They notice a PATCH that wipes the rest", jobs, "body.model_dump(exclude_unset=True)",
           '{"salary": None, **body.model_dump(exclude_unset=True)}')
    notice("They notice a status filter that does nothing", jobs, "if status is not None:", "if False:")
    notice("They notice a total that counts only the page", jobs, "select_from(mine.subquery())", "select_from(mine.limit(limit).subquery())")
    notice("They notice a login with a wrong password", "auth.py", "if user is None or not right:", "if user is None:")
    signature = "def get_current_user(token: Annotated[str, Depends(bearer)], session: SessionDep) -> User:\n"
    anyone = (
        'def get_current_user(token: Annotated[str | None, Depends(OAuth2PasswordBearer(tokenUrl="token", auto_error=False))],'
        " session: SessionDep) -> User:\n    if token is None:\n        return session.get(User, 1) or User(id=1)\n"
    )
    notice("They notice routes that work without a token", "auth.py", signature, anyone)
