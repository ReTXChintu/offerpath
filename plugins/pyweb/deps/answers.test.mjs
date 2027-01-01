// Wrong and alternative answers for the Python web lab, run through the real
// Node helper and pack. `plugins:verify` proves that each solution passes and
// each starter fails; this proves that the checks judge behaviour:
//   - an answer with ONE mistake is red, on the check that is about it;
//   - another correct way to write it is green.
//
//   node scripts/playgrounds/build-packs.mjs pyweb --install
//   node --test plugins/pyweb/deps/answers.test.mjs
//   node --test --test-name-pattern "drf/" plugins/pyweb/deps/answers.test.mjs
//
// Each entry changes the step's own solution: [text to find, its replacement], …
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { loadStep, root, runStep, startLab } from './lab.mjs';

/** key → { wrong: [name, the red check's label, ...changes], other: [name, ...changes] } */
const ANSWERS = {
  'servers/asgi-app': {
    wrong: [
      ['only the first piece of the body is read', /three pieces/, ['more = event.get("more_body", False)', 'more = False']],
      ['the method is ignored', /the method counts/, ['elif route == ("POST", "/echo")', 'elif scope["path"] == "/echo"']],
      ['no content type', /says it is JSON/, ['"headers": [(b"content-type", b"application/json")]', '"headers": []']],
    ],
    other: [
      ['the body in two events', ['    await send({"type": "http.response.body", "body": json.dumps(data).encode()})', '    await send({"type": "http.response.body", "body": json.dumps(data).encode(), "more_body": True})\n    await send({"type": "http.response.body", "body": b""})']],
    ],
  },
  'routes/typed-params': {
    wrong: [
      ['the limit has no upper end', /limit=51/, ['Query(ge=1, le=50)', 'Query(ge=1)']],
      ['the total counts the page', /total counts every match/, ['{"total": len(found),', '{"total": len(found[offset : offset + limit]),']],
      ['any status is accepted', /status=pending/, ['status: Literal["open", "applied", "closed"] | None = None', 'status: str | None = None']],
      ['a Flask-style tuple', /999 is a 404/, ['raise HTTPException(status_code=404, detail="Job not found")', 'return {"detail": "Job not found"}, 404']],
    ],
    other: [
      ['the old style with Query as the default', ['limit: Annotated[int, Query(ge=1, le=50)] = 20', 'limit: int = Query(20, ge=1, le=50)']],
      ['async routes and an enum', ['def list_jobs(', 'async def list_jobs('], ['from fastapi import', 'from enum import StrEnum\n\nfrom fastapi import'], ['app = FastAPI()', 'app = FastAPI()\n\n\nclass Status(StrEnum):\n    OPEN = "open"\n    APPLIED = "applied"\n    CLOSED = "closed"\n'], ['status: Literal["open", "applied", "closed"] | None = None', 'status: Status | None = None']],
    ],
  },
  'pydantic/job-body': {
    wrong: [
      ['a maximum of 0 is not compared', /when the maximum is 0/, ['if self.salary_min is not None and self.salary_max is not None and', 'if self.salary_min and self.salary_max and']],
      ['unknown fields are dropped', /unknown field/, ['extra="forbid", ', '']],
      ['a set loses the order', /in lower case, each one once/, ['list(dict.fromkeys(tag.strip().lower() for tag in tags))', 'sorted({tag.strip().lower() for tag in tags})']],
    ],
    other: [
      ['the tags cleaned in a loop, and a field validator for the salary', ['return list(dict.fromkeys(tag.strip().lower() for tag in tags))', 'out = []\n        for tag in tags:\n            tag = tag.strip().lower()\n            if tag not in out:\n                out.append(tag)\n        return out'], ['    @model_validator(mode="after")\n    def salary_range(self):\n        if self.salary_min is not None and self.salary_max is not None and self.salary_max < self.salary_min:\n            raise ValueError("salary_max can\'t be below salary_min")\n        return self', '    @field_validator("salary_max")\n    @classmethod\n    def salary_range(cls, value, info):\n        low = info.data.get("salary_min")\n        if value is not None and low is not None and value < low:\n            raise ValueError("too low")\n        return value']],
    ],
  },
  'pydantic/partial-update': {
    wrong: [
      ['None is skipped', /clears the note/, ['job.update(patch.model_dump(exclude_unset=True))', 'job.update(patch.model_dump(exclude_none=True, exclude_unset=True))']],
      ['the title may be null', /null for the title/, ['title: str = ""', 'title: str | None = None']],
      ['defaults are written', /Only the salary/, ['exclude_unset=True', '']],
    ],
    other: [
      ['a loop over the fields that were set', ['    job.update(patch.model_dump(exclude_unset=True))', '    for name in patch.model_fields_set:\n        job[name] = getattr(patch, name)']],
      ['null refused by a validator', ['    title: str = ""\n    salary: int = 0', '    title: str | None = None\n    salary: int | None = None'], ['    note: str | None = None\n', '    note: str | None = None\n\n    @field_validator("title", "salary")\n    @classmethod\n    def not_null(cls, value):\n        if value is None:\n            raise ValueError("can\'t be null")\n        return value\n'], ['from pydantic import BaseModel', 'from pydantic import BaseModel, field_validator']],
    ],
  },
  'pydantic/settings': {
    wrong: [
      ['the secret is a plain text', /not in a print/, ['jwt_secret: SecretStr', 'jwt_secret: str']],
      ['a new object for each call', /builds the settings once/, ['@lru_cache\n', '']],
      ['any length for the secret', /short secret/, [' = Field(min_length=32)', '']],
    ],
    other: [
      ['one object made on first use, without lru_cache', ['@lru_cache\ndef get_settings() -> Settings:\n    return Settings()', '_settings = None\n\n\ndef get_settings() -> Settings:\n    global _settings\n    if _settings is None:\n        _settings = Settings()\n    return _settings']],
    ],
  },
  'responses/response-model': {
    wrong: [
      ['the list is forgotten', /GET \/users keeps/, [', response_model=list[UserOut]', '']],
      ['the ban is shown', /exactly the public fields/, ['    created_at: datetime\n', '    created_at: datetime\n    is_banned: bool\n']],
    ],
    other: [
      ['return types instead of response_model', [', response_model=UserOut)\ndef get_user(user_id: int) -> Any:', ')\ndef get_user(user_id: int) -> UserOut:']],
    ],
  },
  'responses/error-shape': {
    wrong: [
      ['the handler is for FastAPI’s own HTTPException', /An unknown path/, ['from starlette.exceptions import HTTPException', 'from fastapi import HTTPException']],
      ['the crash tells everything', /gives nothing away/, ['"Something went wrong on our side"', 'str(exc)']],
      ['the fields in the order of the errors', /Two wrong fields/, ['sorted({str(error["loc"][-1]) for error in exc.errors()})', '[str(error["loc"][-1]) for error in exc.errors()]']],
    ],
    other: [
      ['the domain errors in one handler', ['@app.exception_handler(service.JobClosed)\ndef job_closed(request: Request, exc: service.JobClosed):\n    return problem(409, "job_closed", f"Job {exc.job_id} is closed")', 'async def job_closed(request, exc):\n    return problem(409, "job_closed", f"Job {exc.job_id} is closed")\n\n\napp.add_exception_handler(service.JobClosed, job_closed)']],
    ],
  },
  'responses/request-id': {
    wrong: [
      ['a plain global', /don't mix up/, ['tracing.request_id.set(rid)', 'tracing.request_id = rid'], ['request_id.get()', 'request_id']],
      ['the caller’s id is ignored', /caller's id comes back/, ['request.headers.get("X-Request-ID") or ', '']],
    ],
    other: [
      ['a pure ASGI middleware', ['@app.middleware("http")\nasync def request_id(request: Request, call_next):\n    rid = request.headers.get("X-Request-ID") or str(uuid.uuid4())\n    tracing.request_id.set(rid)\n    response = await call_next(request)\n    response.headers["X-Request-ID"] = rid\n    return response', 'class RequestId:\n    def __init__(self, app):\n        self.app = app\n\n    async def __call__(self, scope, receive, send):\n        rid = dict(scope.get("headers", [])).get(b"x-request-id", b"").decode() or uuid.uuid4().hex\n        tracing.request_id.set(rid)\n\n        async def sending(event):\n            if event["type"] == "http.response.start":\n                event["headers"] = [*event["headers"], (b"x-request-id", rid.encode())]\n            await send(event)\n\n        await self.app(scope, receive, sending)\n\n\napp.add_middleware(RequestId)']],
    ],
  },
  'dependencies/session-per-request': {
    wrong: [
      ['the commit runs after the response', /commit that fails/, [', scope="function"', '']],
      ['the error is swallowed', /409 reaches the client/, ['        session.rollback()\n        raise\n', '        session.rollback()\n']],
      ['no rollback', /rolled back and closed/, ['        session.rollback()\n', '']],
      ['not closed after an error', /After a 409/, ['    finally:\n        session.close()', '    else:\n        session.close()']],
    ],
    other: [
      ['two nested blocks', ['    try:\n        yield session\n        session.commit()\n    except BaseException:\n        session.rollback()\n        raise\n    finally:\n        session.close()', '    try:\n        try:\n            yield session\n        except Exception:\n            session.rollback()\n            raise\n        else:\n            session.commit()\n    finally:\n        session.close()']],
    ],
  },
  'dependencies/overrides': {
    wrong: [
      ['the number of mails only', /wrong person/, ['assert mailer.sent_to == ["asha@example.test"]', 'assert len(mailer.sent_to) == 1']],
      ['the border is not tested', /exactly 24 hours/, ['[1, 24]', '[1, 2]']],
    ],
    other: [],
  },
  'async/off-the-loop': {
    wrong: [
      ['one after the other', /at the same time/, ['    score, salary = await asyncio.gather(\n        run_in_threadpool(fetch_score, job_id),\n        fetch_salary(job_id),\n    )', '    score = await run_in_threadpool(fetch_score, job_id)\n    salary = await fetch_salary(job_id)']],
      ['the blocking call inside gather', /\/report leaves/, ['    score, salary = await asyncio.gather(\n        run_in_threadpool(fetch_score, job_id),', '    async def blocking():\n        return fetch_score(job_id)\n\n    score, salary = await asyncio.gather(\n        blocking(),']],
    ],
    other: [
      ['asyncio.to_thread and a task group', ['    score, salary = await asyncio.gather(\n        run_in_threadpool(fetch_score, job_id),\n        fetch_salary(job_id),\n    )\n    return {"score": score, "salary": salary}', '    async with asyncio.TaskGroup() as group:\n        score = group.create_task(asyncio.to_thread(fetch_score, job_id))\n        salary = group.create_task(fetch_salary(job_id))\n    return {"score": score.result(), "salary": salary.result()}']],
    ],
  },
  'async/after-the-response': {
    wrong: [
      ['the function is called at once', /before the mail is sent/, ['tasks.add_task(send_confirmation, application["id"])', 'tasks.add_task(send_confirmation(application["id"]))']],
      ['the error gets out', /dealt with/, ['    try:\n        mailer.send(application["email"], application["job_id"])\n    except mailer.MailError:\n        FAILED_MAILS.append(application_id)', '    mailer.send(application["email"], application["job_id"])']],
      ['the whole row is passed', /by its id/, ['application = store.load(application_id)', 'application = store.APPLICATIONS[application_id]']],
    ],
    other: [
      ['an async background function', ['def send_confirmation(', 'async def send_confirmation(']],
    ],
  },
  'async/token-stream': {
    wrong: [
      ['collected first', /before the next one/, ['async for piece in model.stream(job_id):', 'for piece in [p async for p in model.stream(job_id)]:']],
      ['done after an error', /no done/, ['    else:\n        yield ServerSentEvent(event="done"', '    finally:\n        yield ServerSentEvent(event="done"']],
      ['plain text chunks', /event stream/, ['response_class=EventSourceResponse', 'response_class=StreamingResponse'], ['from fastapi.sse import EventSourceResponse, ServerSentEvent', 'from fastapi.responses import StreamingResponse\nfrom fastapi.sse import ServerSentEvent'], ['yield ServerSentEvent(event="token", data={"text": piece})', 'yield piece'], ['yield ServerSentEvent(event="error", data={"message": "The model stopped early"})', 'yield "error"'], ['yield ServerSentEvent(event="done", data={"tokens": tokens})', 'yield "done"']],
    ],
    other: [
      ['the lines written by hand', ['@app.get("/jobs/{job_id}/summary", response_class=EventSourceResponse)\nasync def summary(job_id: int) -> AsyncIterable[ServerSentEvent]:', 'def sse(event, data):\n    return f"event: {event}\\ndata: {json.dumps(data)}\\n\\n"\n\n\n@app.get("/jobs/{job_id}/summary")\nasync def summary(job_id: int):\n    return StreamingResponse(events(job_id), media_type="text/event-stream")\n\n\nasync def events(job_id):'], ['from fastapi.sse import EventSourceResponse, ServerSentEvent', 'from fastapi.responses import StreamingResponse'], ['from collections.abc', 'import json\nfrom collections.abc'], ['ServerSentEvent(event="token", data=', 'sse("token", '], ['ServerSentEvent(event="error", data=', 'sse("error", '], ['ServerSentEvent(event="done", data=', 'sse("done", ']],
    ],
  },
  'auth/login': {
    wrong: [
      ['no work for an unknown user', /costs one password check/, ['right = accounts.verify_password(form.password, known_hash)', 'right = bool(user) and accounts.verify_password(form.password, known_hash)']],
      ['the dummy password opens the door', /dummy password/, ['if user is None or not right:', 'user = user or accounts.USERS["old"]\n    if not right:']],
      ['a token for a day', /15 minutes/, ['timedelta(minutes=15)', 'timedelta(days=1)']],
      ['a local time without a zone', /15 minutes/, ['datetime.now(UTC) + TOKEN_LIFE', 'datetime.now() + TOKEN_LIFE + timedelta(hours=5)']],
    ],
    other: [
      ['the expiry as a number, and the function imported by name', ['datetime.now(UTC) + TOKEN_LIFE', 'int((datetime.now(UTC) + TOKEN_LIFE).timestamp())'], ['from accounts import DUMMY_HASH, SECRET, find_user', 'from accounts import DUMMY_HASH, SECRET, find_user, verify_password'], ['right = accounts.verify_password(', 'right = verify_password(']],
    ],
  },
  'auth/current-user': {
    wrong: [
      ['a token without an end', /never expires/, [', options={"require": ["exp", "sub"]}', ''], ['find_user(claims["sub"])', 'find_user(claims.get("sub"))']],
      ['other algorithms', /didn't name/, ['algorithms=["HS256"]', 'algorithms=["HS256", "HS512"]']],
      ['an account that was switched off', /switched off/, [' or not user.active', '']],
    ],
    other: [
      ['the claims checked by hand', [', options={"require": ["exp", "sub"]}', ''], ['    user = find_user(claims["sub"])', '    if "exp" not in claims or "sub" not in claims:\n        raise refused\n    user = find_user(claims["sub"])']],
    ],
  },
  'auth/permissions': {
    wrong: [
      ['a 403 for somebody else’s row', /is a 404 too/, ['    if application is None or not (mine or user.role == "admin"):\n', '    if application is not None and not mine and user.role != "admin":\n        raise HTTPException(status_code=403)\n    if application is None:\n']],
      ['the check on the routes', /new route/, [', dependencies=[Depends(require_role("admin"))])', ')'], ['@admin.get("/users")', '@admin.get("/users", dependencies=[Depends(require_role("admin"))])'], ['status_code=204)', 'status_code=204, dependencies=[Depends(require_role("admin"))])']],
      ['a fixed role', /lets a user in/, ['if user.role != role:', 'if user.role != "admin":']],
      ['admins see only their own', /An admin reads/, ['(mine or user.role == "admin")', 'mine']],
    ],
    other: [
      ['a class as the dependency', ['def require_role(role: str):\n    def check(user: CurrentUser) -> User:\n        if user.role != role:\n            raise HTTPException(status_code=403, detail="You may not do this")\n        return user\n\n    return check', 'class require_role:\n    def __init__(self, role: str):\n        self.role = role\n\n    def __call__(self, user: CurrentUser) -> User:\n        if user.role != self.role:\n            raise HTTPException(status_code=403)\n        return user']],
    ],
  },
  'sqlalchemy/models-and-session': {
    wrong: [
      ['look first, then insert', /database itself refuses/, ['    __table_args__ = (UniqueConstraint("company_id", "title"),)\n', ''], ['    job = Job(title=body.title', '    if session.scalar(select(Job).where(Job.title == body.title, Job.company_id == body.company_id)):\n        raise HTTPException(status_code=409)\n    job = Job(title=body.title']],
      ['a title that is unique everywhere', /Another company/, ['UniqueConstraint("company_id", "title")', 'UniqueConstraint("title")']],
      ['the filter is missing', /status=closed/, ['    if status is not None:\n        query = query.where(Job.status == status)\n', '']],
    ],
    other: [
      ['a unique index and the old query style', ['__table_args__ = (UniqueConstraint("company_id", "title"),)', '__table_args__ = (Index("one_title", "company_id", "title", unique=True),)'], ['from sqlalchemy import ForeignKey', 'from sqlalchemy import Index, ForeignKey'], ['    query = select(Job).order_by(Job.id)\n    if status is not None:\n        query = query.where(Job.status == status)\n    return session.scalars(query).all()', '    query = session.query(Job)\n    if status:\n        query = query.filter_by(status=status)\n    return query.order_by(Job.id).all()']],
      ['the objects connected by the relationship', ['    if session.get(Company, body.company_id) is None:', '    company = session.get(Company, body.company_id)\n    if company is None:'], ['Job(title=body.title, company_id=body.company_id)', 'Job(title=body.title, company=company)']],
    ],
  },
  'sqlalchemy/n-plus-one': {
    wrong: [
      ['only the companies', /GET \/jobs needs/, ['.options(joinedload(Job.company))', '']],
      ['an inner join loses companies', /also for companies without jobs/, ['select(Company).options(selectinload(Company.jobs))', 'select(Company).join(Company.jobs).distinct().options(selectinload(Company.jobs))']],
    ],
    other: [
      ['selectinload for both', ['joinedload(Job.company)', 'selectinload(Job.company)']],
      ['a joined load of the list', ['session.scalars(select(Company).options(selectinload(Company.jobs)).order_by(Company.id)).all()', 'session.scalars(select(Company).options(joinedload(Company.jobs)).order_by(Company.id)).unique().all()']],
    ],
  },
  'django-models/model-rules': {
    wrong: [
      ['the method only on the manager', /after a filter/, ['class JobQuerySet(models.QuerySet):', 'class JobManager(models.Manager):'], ['JobQuerySet.as_manager()', 'JobManager()']],
      ['strictly above', /Equal salaries/, ['salary_max__gte=', 'salary_max__gt=']],
      ['checked only in clean', /maximum below the minimum/, ['            models.CheckConstraint(condition=Q(salary_max__gte=F("salary_min")), name="salary_range"),\n', '']],
      ['protected companies', /Deleting a company/, ['on_delete=models.CASCADE', 'on_delete=models.PROTECT']],
    ],
    other: [
      ['unique_together, pairs as choices, and a longer condition', ['        constraints = [\n            models.UniqueConstraint(fields=["company", "title"], name="one_title_per_company"),\n            models.CheckConstraint(condition=Q(salary_max__gte=F("salary_min")), name="salary_range"),\n        ]', '        unique_together = [("company", "title")]\n        constraints = [\n            models.CheckConstraint(\n                condition=Q(salary_min=None) | Q(salary_max=None) | Q(salary_min__lte=F("salary_max")), name="salary_range"\n            ),\n        ]'], ['choices=Status, default=Status.OPEN', 'choices=[("open", "Open"), ("applied", "Applied"), ("closed", "Closed")], default="open"']],
    ],
  },
  'django-models/data-migration': {
    wrong: [
      ['no way back', /can be reversed/, ['RunPython(fill_company, restore_name)', 'RunPython(fill_company)']],
      ['a way back that does nothing', /restores the names/, ['RunPython(fill_company, restore_name)', 'RunPython(fill_company, migrations.RunPython.noop)']],
      ['the spaces stay', /Each different name/, ['job.company_name.strip() or "Unknown"', 'job.company_name if job.company_name.strip() else "Unknown"']],
      ['the model is imported', /run on a table with data/, ['    Job = apps.get_model("jobs", "Job")\n    Company = apps.get_model("jobs", "Company")\n    for job in Job.objects.all():', '    from jobs.models import Company, Job\n    for job in Job.objects.all():']],
    ],
    other: [
      ['one update for each name', ['    for job in Job.objects.all():\n        name = job.company_name.strip() or "Unknown"\n        job.company, _ = Company.objects.get_or_create(name=name)\n        job.save(update_fields=["company"])', '    for raw in set(Job.objects.values_list("company_name", flat=True)):\n        company, _ = Company.objects.get_or_create(name=raw.strip() or "Unknown")\n        Job.objects.filter(company_name=raw).update(company=company)']],
    ],
  },
  'django-orm/related-rows': {
    wrong: [
      ['a prefetch that the filter ignores', /needs 2 queries/, ['        Prefetch("jobs", queryset=open_jobs, to_attr="open_jobs")', '        "jobs"'], ['[job.title for job in company.open_jobs]', '[job.title for job in company.jobs.filter(is_open=True).order_by("title")]']],
      ['closed jobs in the list', /same open jobs/, ['Job.objects.filter(is_open=True)', 'Job.objects']],
    ],
    other: [
      ['a plain prefetch, filtered in Python', ['        Prefetch("jobs", queryset=open_jobs, to_attr="open_jobs")', '        "jobs"'], ['[job.title for job in company.open_jobs]', 'sorted(job.title for job in company.jobs.all() if job.is_open)']],
    ],
  },
  'django-orm/f-and-q': {
    wrong: [
      ['read, add, write', /one UPDATE and no SELECT/, ['    Job.objects.filter(id=job_id).update(views=F("views") + 1)', '    job = Job.objects.get(id=job_id)\n    Job.objects.filter(id=job_id).update(views=job.views + 1)']],
      ['the title only', /search looks in/, [' | Q(company__name__icontains=text)', '']],
      ['a salary of 0 is no filter', /min_salary=0/, ['if min_salary is not None:', 'if min_salary:']],
      ['companies without jobs are left out', /counts per company/, ['        .order_by("name")\n', '        .filter(total__gt=0)\n        .order_by("name")\n']],
    ],
    other: [
      ['the closed jobs left out with a Q', ['    jobs = jobs.exclude(status="closed")\n', '    jobs = jobs.filter(~Q(status="closed"))\n']],
    ],
  },
  'django-orm/all-or-nothing': {
    wrong: [
      ['no lock', /same slot/, ['.select_for_update()', '']],
      ['the mail goes out at once', /waits for the commit/, ['transaction.on_commit(lambda: mailer.send_confirmation(email))', 'mailer.send_confirmation(email)']],
      ['the error is caught inside', /slot is not lost/, ['            booking = Booking.objects.create(day=day, email=email)\n', '            try:\n                with transaction.atomic():\n                    booking = Booking.objects.create(day=day, email=email)\n            except IntegrityError:\n                booking = None\n'], ['    return booking', '    if booking is None:\n        raise AlreadyBooked\n    return booking']],
    ],
    other: [
      ['a conditional update instead of a lock', ['            day = InterviewDay.objects.select_for_update().get(pk=day_id)\n            if day.slots < 1:\n                raise NoSlots\n            day.slots -= 1\n            day.save(update_fields=["slots"])\n            booking = Booking.objects.create(day=day, email=email)', '            if not InterviewDay.objects.filter(pk=day_id, slots__gt=0).update(slots=F("slots") - 1):\n                raise NoSlots\n            booking = Booking.objects.create(day_id=day_id, email=email)'], ['from django.db import IntegrityError, transaction', 'from django.db import IntegrityError, transaction\nfrom django.db.models import F']],
    ],
  },
  'django-views/views-and-urls': {
    wrong: [
      ['a GET closes the job', /GET on close/, ['@require_POST\n', '']],
      ['back to the list', /To the detail page/, ['redirect("jobs:detail", job_id=job.pk)', 'redirect("jobs:list")']],
      ['get without a 404', /unknown job is a 404/, ['def job_detail(request, job_id):\n    job = get_object_or_404(Job, pk=job_id)', 'def job_detail(request, job_id):\n    job = Job.objects.get(pk=job_id)']],
    ],
    other: [
      ['require_http_methods and get_absolute_url-style reverse', ['@require_POST\n', '@require_http_methods(["POST"])\n'], ['import require_GET, require_POST', 'import require_GET, require_http_methods'], ['return redirect("jobs:detail", job_id=job.pk)', 'return redirect(reverse("jobs:detail", args=[job.pk]))'], ['from django.shortcuts', 'from django.urls import reverse\nfrom django.shortcuts']],
    ],
  },
  'django-views/model-form': {
    wrong: [
      ['a fresh form after an error', /what was typed/, ['            return redirect("jobs:list")\n    else:\n        form = JobForm()', '            return redirect("jobs:list")\n    form = JobForm()']],
      ['the salaries read with brackets', /isn't a number/, ['data.get("salary_min"), data.get("salary_max")', 'data["salary_min"], data["salary_max"]']],
      ['no login', /sent to the login page/, ['@login_required\n', '']],
      ['no CSRF check', /Without the CSRF token/, ['@login_required\n', '@csrf_exempt\n@login_required\n'], ['from django.shortcuts', 'from django.views.decorators.csrf import csrf_exempt\nfrom django.shortcuts']],
    ],
    other: [
      ['the owner set on form.instance', ['            job = form.save(commit=False)\n            job.owner = request.user\n            job.save()', '            form.instance.owner = request.user\n            form.save()'], ['    if request.method == "POST":\n        form = JobForm(request.POST)\n        if form.is_valid():', '    if request.method == "POST":\n        form = JobForm(data=request.POST)\n        if form.is_valid():']],
    ],
  },
  'django-views/admin': {
    wrong: [
      ['the search is in the title only', /zebra/, ['"company__name"]\n    readonly', ']\n    readonly']],
      ['views can be changed', /not as an input/, ['    readonly_fields = ["views"]\n', '']],
      ['the action closes everything', /only those/, ['queryset.update(', 'Job.objects.update(']],
    ],
    other: [
      ['registered with a call, the action as a function', ['@admin.register(Job)\n', ''], ['        queryset.update(status="closed")\n', '        for job in queryset:\n            job.status = "closed"\n            job.save()\n\n\nadmin.site.register(Job, JobAdmin)\n']],
    ],
  },
  'drf/serializer': {
    wrong: [
      ['a PATCH compares only what was sent', /PATCH of only the maximum/, ['attrs[name] if name in attrs else getattr(self.instance, name, None)', 'attrs.get(name)']],
      ['null is taken for missing', /Clearing the minimum/, ['attrs[name] if name in attrs else getattr(self.instance, name, None)', 'attrs.get(name) or getattr(self.instance, name, None)']],
      ['the status can be set', /can't set the status/, ['        read_only_fields = ["status"]\n', '']],
      ['the error is on the whole object', /error is on salary_max/, ['{"salary_max": "The maximum can\'t be below the minimum."}', '"The maximum can\'t be below the minimum."']],
    ],
    other: [
      ['a method field for the name', ['serializers.CharField(source="company.name", read_only=True)', 'serializers.SerializerMethodField()'], ['    def validate_title', '    def get_company_name(self, job):\n        return job.company.name\n\n    def validate_title']],
    ],
  },
  'drf/viewset': {
    wrong: [
      ['the close action takes any job', /Closing somebody else's/, ['job = self.get_object()', 'job = Job.objects.get(pk=pk)']],
      ['the company for each row', /at most 2 queries/, ['.select_related("company")', '']],
      ['only the list is filtered', /GET on somebody else's/, ['        return Job.objects.filter(owner=self.request.user)', '        mine = Job.objects.filter(owner=self.request.user) if self.action == "list" else Job.objects\n        return mine']],
    ],
    other: [
      ['the queryset attribute, narrowed', ['    serializer_class = JobSerializer\n', '    queryset = Job.objects.select_related("company").order_by("id")\n    serializer_class = JobSerializer\n'], ['return Job.objects.filter(owner=self.request.user).select_related("company").order_by("id")', 'return super().get_queryset().filter(owner=self.request.user)'], [', basename="job"', '']],
    ],
  },
  'drf/permissions-throttle': {
    wrong: [
      ['one limit for each job', /Three reports a minute/, ['    rate = "3/min"\n', '    rate = "3/min"\n\n    def get_cache_key(self, request, view):\n        return f"{super().get_cache_key(request, view)}-{view.kwargs[\'pk\']}"\n']],
      ['reading is limited too', /Reading is not limited/, ['    permission_classes = [IsOwnerOrReadOnly]\n', '    permission_classes = [IsOwnerOrReadOnly]\n    throttle_classes = [ReportThrottle]\n']],
      ['no check of the row', /can't change it/, ['    def has_object_permission(self, request, view, obj):\n        return request.method in permissions.SAFE_METHODS or obj.owner == request.user\n', '']],
    ],
    other: [
      ['IsAuthenticatedOrReadOnly and a class for the row', ['    def has_permission(self, request, view):\n        return request.method in permissions.SAFE_METHODS or request.user.is_authenticated\n\n', ''], ['permission_classes = [IsOwnerOrReadOnly]', 'permission_classes = [permissions.IsAuthenticatedOrReadOnly, IsOwnerOrReadOnly]']],
    ],
  },
  'django-safety/untrusted-input': {
    wrong: [
      ['the text in the SQL', /injected UNION/, ['    return Job.objects.filter(owner_id=owner_id, title__icontains=text).order_by("id")', '    return Job.objects.raw(f"SELECT * FROM jobs_job WHERE owner_id = {owner_id} AND title LIKE \'%%{text}%%\' ORDER BY id")']],
      ['only the text of the link is escaped', /onmouseover/, ['format_html(\'<a href="/jobs/{}/" title="{}">{}</a>\', job.pk, job.title, job.title)', 'mark_safe(f\'<a href="/jobs/{job.pk}/" title="{job.title}">{escape(job.title)}</a>\')'], ['from django.utils.html import format_html', 'from django.utils.html import escape\nfrom django.utils.safestring import mark_safe']],
      ['a slash is enough', /\/\/evil/, ['if not url_has_allowed_host_and_scheme(target, allowed_hosts={request.get_host()}):', 'if not target.startswith("/"):']],
      ['a string that gets escaped again', /shown as it was typed/, ['return format_html(', 'return "".join(format_html('], ['job.pk, job.title, job.title)', 'job.pk, job.title, job.title))']],
    ],
    other: [
      ['raw SQL with parameters', ['return Job.objects.filter(owner_id=owner_id, title__icontains=text).order_by("id")', 'return Job.objects.raw(\n        "SELECT * FROM jobs_job WHERE owner_id = %s AND title LIKE %s ORDER BY id", [owner_id, f"%{text}%"]\n    )']],
    ],
  },
  'django-safety/django-tests': {
    wrong: [
      ['one user only', /anyone can withdraw/, ['    def test_cannot_withdraw_for_somebody_else(self):\n        self.client.force_login(self.asha)\n        self.assertEqual(self.withdraw(self.other).status_code, 404)\n        self.other.refresh_from_db()\n        self.assertEqual(self.other.status, "sent")\n', '    def test_another(self):\n        pass\n']],
      ['the status is not read again', /isn't saved/, ['        self.mine.refresh_from_db()\n        self.assertEqual(self.mine.status, "withdrawn")\n', '']],
    ],
    other: [],
  },
  'background-work/task-on-commit': {
    wrong: [
      ['enqueued inside the transaction', /nothing is queued yet/, ['transaction.on_commit(lambda: send_confirmation.enqueue(application.pk))', 'send_confirmation.enqueue(application.pk)']],
      ['a second mail', /no second mail/, ['filter(pk=application_id, confirmed_at=None)', 'filter(pk=application_id)']],
      ['the email is passed', /carries the id/, ['def send_confirmation(application_id):', 'def send_confirmation(application_id, email=None):'], ['enqueue(application.pk)', 'enqueue(application.pk, application.email)']],
      ['get on a missing row', /deleted application/, ['    application = waiting.first()', '    application = Application.objects.get(pk=application_id)'], ['if application is None or not waiting.update(', 'if not waiting.update(']],
    ],
    other: [
      ['a keyword argument, and a simple look first', ['    waiting = Application.objects.filter(pk=application_id, confirmed_at=None)\n    application = waiting.first()\n    # Only one worker can change the row from "empty" to a time.\n    if application is None or not waiting.update(confirmed_at=timezone.now()):\n        return\n    mailer.send(application.email, f"We got your application for {application.job}")', '    application = Application.objects.filter(pk=application_id).first()\n    if not application or application.confirmed_at:\n        return\n    mailer.send(application.email, f"We got your application for {application.job}")\n    application.confirmed_at = timezone.now()\n    application.save()'], ['enqueue(application.pk)', 'enqueue(application_id=application.pk)']],
    ],
  },
  'flask-and-choosing/flask-app': {
    wrong: [
      ['an id from the length', /one above the highest/, ['max(jobs, default=0) + 1', 'len(jobs) + 1']],
      ['a handler for 404 only', /wrong method/, ['app.register_error_handler(HTTPException, error_as_json)', 'app.register_error_handler(404, error_as_json)\n    app.register_error_handler(400, error_as_json)']],
      ['a list crashes', /A list as the body/, ['data.get("title") if isinstance(data, dict) else None', 'data.get("title")']],
      ['one dict for all apps', /second app/, ['    app.config["JOBS"] = jobs\n', '    app.config["JOBS"] = SHARED\n    SHARED.update(jobs)\n'], ['jobs_api = Blueprint', 'SHARED = {}\njobs_api = Blueprint']],
    ],
    other: [
      ['routes inside the factory', ['    app.register_blueprint(jobs_api)\n', '    app.add_url_rule("/jobs/<int:job_id>", view_func=get_job)\n    app.add_url_rule("/jobs", view_func=create_job, methods=["POST"])\n'], ['@jobs_api.get("/<int:job_id>")\n', ''], ['@jobs_api.post("")\n', '']],
    ],
  },
  'project/routers-and-data': {
    wrong: [
      ['the owner is not checked', /somebody else's job/, ['select(Job).where(Job.id == job_id, Job.owner_id == user.id)', 'select(Job).where(Job.id == job_id)']],
      ['the oldest first', /newest first/, ['Job.id.desc()', 'Job.id']],
      ['the total of the page', /total counts all/, ['return {"total": total,', 'return {"total": len(items),']],
      ['the PATCH writes defaults', /Only the status changed/, ['exclude_unset=True', '']],
    ],
    other: [],
  },
  'project/accounts': {
    wrong: [
      ['the email as the subject', /sub is the user's id/, ['"sub": str(user.id)', '"sub": user.email'], ['session.get(User, int(claims["sub"]))', 'session.scalar(select(User).where(User.email == claims["sub"]))']],
      ['a strange subject crashes', /no id/, ['(jwt.InvalidTokenError, ValueError)', 'jwt.InvalidTokenError']],
      ['capitals make a second account', /Also in capitals/, ['return email.lower()', 'return email']],
      ['no rollback, and a 500', /same email again/, ['    except IntegrityError:\n        session.rollback()\n        raise HTTPException(status_code=409, detail="This email already has an account") from None', '    except ValueError:\n        raise']],
    ],
    other: [
      ['look first as well, and keep the constraint', ['    user = User(email=body.email,', '    if session.scalar(select(User).where(User.email == body.email)):\n        raise HTTPException(status_code=409)\n    user = User(email=body.email,']],
    ],
  },
  'project/tests': {
    wrong: [
      ['one user only', /anyone can open/, ['    assert client.get(f"/jobs/{job}", headers=ravi).status_code == 404\n    assert client.patch(f"/jobs/{job}", json={"title": "Hacked"}, headers=ravi).status_code == 404\n    assert client.delete(f"/jobs/{job}", headers=ravi).status_code == 404\n', '']],
      ['a database that stays', /twice in a row/, ['    engine = make_engine()\n    Base.metadata.create_all(engine)\n', '    engine = ENGINE\n'], ['@pytest.fixture\n', 'ENGINE = make_engine()\nBase.metadata.create_all(ENGINE)\n\n\n@pytest.fixture\n'], ['    asha = sign_in(client, "asha")\n    for n in range(3):', '    asha = sign_in(client, "meera")\n    for n in range(3):']],
    ],
    other: [],
  },
};

const change = (code, changes, where) =>
  changes.reduce((text, [find, replace]) => {
    assert.equal(text.split(find).length, 2, `${where}: "${find.slice(0, 60)}" is not in the solution exactly once`);
    return text.replace(find, () => replace);
  }, code);

let helper;
before(async () => {
  helper = await startLab();
});
after(() => helper?.stop());

describe('answers', { concurrency: 2 }, () => {
  it('every code step has wrong answers here', () => {
    const steps = readdirSync(join(root, 'lessons')).flatMap((dir) => {
      const text = readFileSync(join(root, 'lessons', dir, 'lesson.md'), 'utf8');
      return [...text.matchAll(/^## step (\S+)\n(?:[a-z]+: .*\n)*?kind: code$/gm)].map((m) => `${dir.replace(/^\d+-/, '')}/${m[1]}`);
    });
    assert.ok(steps.length >= 25);
    assert.deepEqual(steps.filter((s) => !ANSWERS[s]), []);
  });
  for (const [key, { wrong, other }] of Object.entries(ANSWERS)) {
    for (const [name, red, ...changes] of wrong)
      it(`${key}, wrong: ${name}`, { timeout: 240_000 }, async () => {
        const step = loadStep(key);
        const res = await runStep(helper, step, change(step.solution, changes, `${key} ${name}`));
        const bad = res.checks.filter((c) => !c.ok).map((c) => c.label);
        assert.ok(bad.some((label) => red.test(label)), `red: ${JSON.stringify(bad)}; wanted ${red}`);
      });
    for (const [name, ...changes] of other)
      it(`${key}, also right: ${name}`, { timeout: 240_000 }, async () => {
        const step = loadStep(key);
        const res = await runStep(helper, step, change(step.solution, changes, `${key} ${name}`));
        assert.deepEqual(res.checks.filter((c) => !c.ok), []);
      });
  }
});
