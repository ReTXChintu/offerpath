// Tests for the Python web lab's harness, through the real Node helper with
// the real pack and only the environment the desktop passes on:
//
//   node scripts/playgrounds/build-packs.mjs pyweb --install
//   node --test plugins/pyweb/deps/harness.test.mjs
//
// The last group asks the frameworks themselves for the facts that the
// predict steps teach.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { repo, root, runStep, startLab } from './lab.mjs';

let helper;
before(async () => {
  helper = await startLab();
});
after(() => helper?.stop());

const run = (code, checks, extra = {}) =>
  runStep(helper, { id: 't', key: 'test/t', title: 'T', extra: { 'checks.py': checks, ...extra } }, code);
const GET = (stack, path = '/a') => `STACK = "${stack}"
LIMIT = 3


def check(ctx, t):
    m = ctx.app()
    if not m:
        return
    t.good("It loads")
    t.status(ctx.client(m.app).get("${path}"), 200, "It answers")
`;
const APP = 'from fastapi import FastAPI\n\napp = FastAPI()\n\n\n@app.get("/a")\n';
const red = (r) => r.checks.filter((c) => !c.ok);
const green = (r) => assert.deepEqual(red(r), []);

describe('the runner', { timeout: 600_000 }, () => {
  it('shares runner.py with the Python plugin', () => {
    const read = (id) => readFileSync(join(repo, 'plugins', id, 'harness', id === 'python' ? 'runner.py' : 'py/runner.py'), 'utf8');
    assert.equal(read('pyweb').replace(/\r/g, ''), read('python').replace(/\r/g, ''), 'copy plugins/python/harness/runner.py again');
  });

  it('runs an app and shows its answers and prints', async () => {
    const r = await run(`${APP}def a():\n    print("hello from the route")\n    return {"n": 1}\n`, GET('fastapi'));
    green(r);
    assert.deepEqual(r.output.find((o) => o.type === 'json'), { type: 'json', title: 'GET /a', status: 200, value: { n: 1 } });
    assert.deepEqual(r.output.find((o) => o.type === 'logs')?.lines, ['hello from the route']);
  });

  it('points at the line of an exception in a route', async () => {
    const r = await run(`${APP}def a():\n    return 1 / 0\n`, GET('fastapi'));
    assert.match(red(r)[0].message, /got 500: your code raised ZeroDivisionError: division by zero \(your code, line 8\)/);
  });

  it('points at a syntax error and at an error while loading', async () => {
    let r = await run('from fastapi import FastAPI\napp = FastAPI(\n', GET('fastapi'));
    assert.match(red(r)[0].message, /SyntaxError on line 2/);
    r = await run('from fastapi import FastAPI\n\napp = FastApi()\n', GET('fastapi'));
    assert.match(red(r)[0].message, /NameError: name 'FastApi' is not defined.*\(your code, line 3\)/);
  });

  it('keeps the editor’s line numbers in a buffer with several files', async () => {
    const code = '# ==== file: main.py ====\nfrom fastapi import FastAPI\n\nimport other\n\napp = FastAPI()\napp.get("/a")(other.a)\n\n# ==== file: other.py ====\ndef a():\n    return {}["x"]\n';
    const r = await run(code, GET('fastapi'));
    assert.match(red(r)[0].message, /KeyError: 'x' \(your code, line 11\)/);
  });

  it('doesn’t call a given file "your code"', async () => {
    const r = await run(`import given_one\n${APP}def a():\n    return given_one.broken()\n`, GET('fastapi'), {
      'given.py': '# ==== file: given_one.py ====\ndef broken():\n    raise ValueError("deep")\n',
    });
    assert.match(red(r)[0].message, /ValueError: deep \(your code, line 9\)/);
  });

  it('says which file of the buffer is missing', async () => {
    const r = await run('# ==== file: main.py ====\nx = 1\n', `FILES = ["main.py", "other.py"]\n${GET('plain')}`);
    assert.match(red(r)[0].message, /starts the file other\.py/);
  });

  it('stops an endless loop, keeps the lines before it and says where it was', async () => {
    const r = await run(`${APP}def a():\n    while True:\n        pass\n`, GET('fastapi'));
    assert.equal(r.checks[0].label, 'It loads');
    assert.match(red(r)[0].message, /Stopped after 3 seconds.*line (8|9) of your code/s);
  });

  it('stops an await that never ends', async () => {
    const r = await run(`import asyncio\n${APP}async def a():\n    await asyncio.Event().wait()\n`, GET('fastapi'));
    assert.match(red(r)[0].message, /Stopped after 3 seconds/);
  });

  it('stops code that takes all the memory', async () => {
    const r = await run(`${APP}def a():\n    rows = []\n    while True:\n        rows.append(bytearray(5_000_000))\n`, GET('fastapi'));
    assert.match(red(r)[0].message, /more than 700 MB of memory.*line \d+ of your code/s);
  });

  it('survives a hard exit of the learner’s code', async () => {
    let r = await run(`import os\n${APP}def a():\n    os._exit(3)\n`, GET('fastapi'));
    assert.equal(r.passed, false);
    assert.match(red(r)[0].message, /Python stopped early/);
    r = await run(`import sys\n${APP}def a():\n    sys.exit(3)\n`, GET('fastapi'));
    assert.equal(r.passed, false);
  });

  it('reaches no other computer, program or folder', async () => {
    const body = (line) => `${APP}def a():\n    ${line}\n    return 1\n`;
    let r = await run(body('import socket; socket.create_connection(("192.0.2.1", 80), 1)'), GET('fastapi'));
    assert.match(red(r)[0].message, /The lab is offline/);
    r = await run(body('import httpx2; httpx2.get("http://example.test/")'), GET('fastapi'));
    assert.match(red(r)[0].message, /The lab is offline|ConnectError/);
    r = await run(body('import os; os.system("echo hi")'), GET('fastapi'));
    assert.match(red(r)[0].message, /can't start other programs/);
    r = await run(body('open("../../../outside.txt", "w").write("x")'), GET('fastapi'));
    assert.match(red(r)[0].message, /only write files in its own folder/);
    assert.ok(!existsSync(join(root, 'outside.txt')) && !existsSync(join(root, '..', 'outside.txt')));
  });

  it('gives each check a fresh Python, side by side too', async () => {
    const code = `import builtins\n\nbuiltins.seen = getattr(builtins, "seen", 0) + 1\n${APP}def a():\n    return builtins.seen\n`;
    const checks = `STACK = "fastapi"\n\n\ndef check(ctx, t):\n    m = ctx.app()\n    t.equal(ctx.client(m.app).get("/a").json(), 1, "Nothing is left from another check")\n`;
    for (const r of await Promise.all([1, 2, 3].map(() => run(code, checks)))) green(r);
    green(await run(code, checks));
  });

  it('shows neither the run’s folder nor the computer’s environment', async () => {
    const r = await run(`import os\n${APP}def a():\n    return sorted(k for k in os.environ if k.upper() not in ("SYSTEMROOT", "WINDIR", "LANG"))\n`, GET('fastapi'));
    const shown = r.output.find((o) => o.type === 'json').value;
    assert.deepEqual(shown.filter((k) => !/^(TEMP|TMP|TMPDIR|HOME|USERPROFILE|PYTHON\w+|LC_CTYPE)$/.test(k)), []);
    const failing = await run('def test_a():\n    assert [1] == [2]\n', 'STACK = "fulltest"\nFILE = "test_x.py"\n\n\ndef check(ctx, t):\n    r = ctx.pytest()\n    ctx.tests_pass(r)\n    t.info("out", r.output)\n');
    assert.match(red(failing)[0].message, /test_a: assert \[1\] == \[2\].*\(your code, line 2\)/s);
    assert.doesNotMatch(JSON.stringify(failing), /runs[\\/]+run-/);
  });

  it('points at the line of a Django model that doesn’t load', async () => {
    const checks = 'STACK = "django"\nFILE = "jobs/models.py"\n\n\ndef check(ctx, t):\n    if ctx.project():\n        t.good("ok")\n';
    const r = await run('from django.db import models\n\n\nclass Job(models.Model):\n    title = models.CharFeld(max_length=5)\n', checks);
    assert.match(red(r)[0].message, /AttributeError.*CharFeld.*\(your code, line 5\)/s);
  });

  it('leaves no Python behind when the helper stops', async () => {
    const other = await startLab();
    await runStep(other, { id: 't', key: 't/t', title: 'T', extra: { 'checks.py': GET('fastapi') } }, `${APP}def a():\n    return 1\n`);
    await new Promise((r) => setTimeout(r, 300)); // its spare is starting
    await other.stop();
    await new Promise((r) => setTimeout(r, 500));
    const mine = pythonsOf(join(root, 'pack-data'));
    // This file's own helper may hold one spare.
    assert.ok(mine <= 1, `${mine} Pythons are still running`);
  });
});

/** How many processes run the pack's Python. */
function pythonsOf(folder) {
  if (process.platform === 'win32') {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', `@(Get-Process python -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '${folder.replace(/'/g, "''")}*' }).Count`], { encoding: 'utf8' });
    return Number(out.trim());
  }
  if (!existsSync('/proc')) return 0;
  return readdirSync('/proc').filter((pid) => {
    try {
      return /^\d+$/.test(pid) && readFileSync(`/proc/${pid}/cmdline`, 'utf8').startsWith(folder);
    } catch {
      return false;
    }
  }).length;
}

describe('the facts the predict steps teach', { timeout: 600_000 }, () => {
  it('routes/route-order: the parameter route wins, and the answer is a 422', async () => {
    const code = `${APP.replace('@app.get("/a")\n', '')}@app.get("/jobs/{job_id}")\ndef get_job(job_id: int):\n    return {"id": job_id}\n\n\n@app.get("/jobs/latest")\ndef latest_job():\n    return {"id": 42}\n\n\n@app.get("/other/{job_id:int}")\ndef other(job_id: int):\n    return 1\n\n\n@app.get("/other/latest")\ndef other_latest():\n    return 2\n`;
    green(await run(code, `STACK = "fastapi"\n\n\ndef check(ctx, t):\n    c = ctx.client(ctx.app().app)\n    t.status(c.get("/jobs/latest"), 422, "422")\n    t.equal(c.get("/other/latest").json(), 2, "a converter lets the next route try")\n`));
  });

  it('async/blocking-call: async def blocks the others, def doesn’t', async () => {
    const code = `import time\n\n${APP}async def a():\n    time.sleep(0.2)\n\n\n@app.get("/b")\ndef b():\n    time.sleep(0.2)\n`;
    green(await run(code, `STACK = "fastapi"\n\n\ndef check(ctx, t):\n    m = ctx.app()\n    _, slow, gap = ctx.together(m.app, ["/a"] * 5)\n    t.ok(slow >= 0.99 and gap >= 0.19, "one after the other", f"{slow} {gap}")\n    _, fast, _ = ctx.together(m.app, ["/b"] * 5)\n    t.ok(fast < slow * 0.8, "side by side", f"{fast} against {slow}")\n`));
  });

  it('sqlalchemy/lazy-load-async: a lazy load is a MissingGreenlet, a joined one works', async () => {
    const code = `import asyncio

from sqlalchemy import ForeignKey, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, joinedload, mapped_column, relationship
from sqlalchemy.pool import StaticPool


class Base(DeclarativeBase):
    pass


class Company(Base):
    __tablename__ = "companies"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]


class Job(Base):
    __tablename__ = "jobs"
    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    company: Mapped[Company] = relationship()


async def main():
    out = []
    engine = create_async_engine("sqlite+aiosqlite://", poolclass=StaticPool)
    async with engine.begin() as c:
        await c.run_sync(Base.metadata.create_all)
    async with AsyncSession(engine) as s:
        s.add(Job(id=1, company=Company(name="Acme")))
        await s.commit()
    async with AsyncSession(engine) as s:
        job = await s.get(Job, 1)
        try:
            job.company.name
        except SQLAlchemyError as err:
            out.append("missing" if "MissingGreenlet" in f"{type(err)}{err}" else str(err))
    async with AsyncSession(engine) as s:
        job = await s.scalar(select(Job).options(joinedload(Job.company)))
        out.append(job.company.name)
        await s.commit()
        try:
            job.company_id
        except SQLAlchemyError as err:
            out.append("expired" if "MissingGreenlet" in f"{type(err)}{err}" else str(err))
    await engine.dispose()
    return out
`;
    green(await run(code, `STACK = "sql"\n\n\ndef check(ctx, t):\n    t.equal(ctx.settle(ctx.load("main").main()), ["missing", "Acme", "expired"], "as taught")\n`));
  });

  it('sqlalchemy/alembic-rename: autogenerate adds one column and drops the other', async () => {
    const code = `from alembic.autogenerate import produce_migrations, render_python_code
from alembic.migration import MigrationContext
from sqlalchemy import Column, Integer, MetaData, Table, create_engine


def generate():
    engine = create_engine("sqlite://")
    old, new = MetaData(), MetaData()
    Table("jobs", old, Column("id", Integer, primary_key=True), Column("salary", Integer))
    Table("jobs", new, Column("id", Integer, primary_key=True), Column("salary_min", Integer))
    with engine.connect() as c:
        old.create_all(c)
        return render_python_code(produce_migrations(MigrationContext.configure(c), new).upgrade_ops)
`;
    const checks = `STACK = "alembic"\n\n\ndef check(ctx, t):\n    text = ctx.load("generate").generate()\n    t.ok("op.add_column('jobs'" in text and "op.drop_column('jobs', 'salary')" in text and "alter_column" not in text, "add and drop", text)\n`;
    green(await run(code, checks));
  });

  it('django-orm/lazy-querysets: two queries', async () => {
    const code = 'from django.db import models\n\n\nclass Job(models.Model):\n    title = models.CharField(max_length=9)\n    status = models.CharField(max_length=9, default="open")\n    remote = models.BooleanField(default=True)\n';
    const checks = `STACK = "django"
FILE = "jobs/models.py"


def check(ctx, t):
    ctx.project()
    from jobs.models import Job

    Job.objects.create(title="a")
    Job.objects.create(title="b")
    with ctx.queries() as sent:
        jobs = Job.objects.filter(status="open")
        if jobs:
            len(jobs)
            for job in jobs:
                job.title
            jobs.filter(remote=True).count()
    t.equal(len(sent.all), 2, "two queries", str(sent.all))
`;
    green(await run(code, checks));
  });

  it('django-safety/signals: update() and bulk_create() send none, delete() does', async () => {
    const code = 'from django.db import models\n\n\nclass Job(models.Model):\n    status = models.CharField(max_length=9, default="open")\n';
    const checks = `STACK = "django"
FILE = "jobs/models.py"


def check(ctx, t):
    ctx.project()
    from django.db.models.signals import post_delete, post_save
    from jobs.models import Job

    seen = []
    saved, deleted = lambda **k: seen.append("save"), lambda **k: seen.append("delete")
    post_save.connect(saved, sender=Job)
    post_delete.connect(deleted, sender=Job)
    Job.objects.bulk_create(Job() for _ in range(3))
    Job.objects.update(status="closed")
    t.equal(seen, [], "nothing")
    Job.objects.all().delete()
    t.equal(seen, ["delete"] * 3, "three deletes")
`;
    green(await run(code, checks));
  });

  it('flask-and-choosing/connection-math: the pool is 5 and 10 more', async () => {
    const code = 'from sqlalchemy import create_engine\n\nengine = create_engine("sqlite:///file.db")\n';
    green(await run(code, `STACK = "sql"\n\n\ndef check(ctx, t):\n    pool = ctx.load("engine").engine.pool\n    t.equal((pool.size(), pool._max_overflow), (5, 10), "the defaults")\n`));
  });

  it('the dependency and settings lessons: clean-up after the response, and Redis-free defaults', async () => {
    const code = `from typing import Annotated\n\nfrom fastapi import Depends\n${APP.replace('@app.get("/a")\n', '')}LOG = []\n\n\ndef late():\n    yield 1\n    LOG.append("clean")\n\n\n@app.get("/a")\ndef a(x: Annotated[int, Depends(late)]):\n    return x\n\n\n@app.get("/b")\ndef b(x: Annotated[int, Depends(late, scope="function")]):\n    return x\n`;
    const checks = `STACK = "fastapi"


def check(ctx, t):
    m = ctx.app("LOG")

    def go(path):
        m.LOG.clear()

        async def receive():
            return {"type": "http.request", "body": b"", "more_body": False}

        async def send(event):
            if event["type"] == "http.response.body":
                m.LOG.append("sent")

        scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "GET", "path": path,
                 "raw_path": path.encode(), "query_string": b"", "headers": [], "scheme": "http", "root_path": "",
                 "server": ("x", 80), "client": ("x", 1)}
        ctx.settle(m.app(scope, receive, send))
        return m.LOG

    t.equal(go("/a"), ["sent", "clean"], "by default after the response")
    t.equal(go("/b"), ["clean", "sent"], "with the function scope before it")
`;
    green(await run(code, checks));
  });
});
