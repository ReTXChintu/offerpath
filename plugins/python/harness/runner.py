# The Python side of the Python plugin's check harness (docs/learn.md,
# "Node plugins"; harness/index.mjs starts it in Pyodide).
#
# The learner's code is written to /work/main.py (or the file the step's
# checks.py names in FILE), the step's other files next to it, and the step's
# checks.py is run as a module. It defines:
#
#     FILE = "main.py"     # optional: the learner's file name
#     LIMIT = 5            # optional: seconds before the checks are stopped
#
#     def check(ctx, t):   # or: async def check(ctx, t)
#         m = ctx.load("add")
#         if not m:
#             return
#         t.equal(m.add(2, 3), 5, "add(2, 3) is 5")
#
# `t` mirrors the Node plugins' tester: ok, good (a green line), fail, info,
# equal (with exact types: 2 is not 2.0, True is not 1), raises and verdict.
# `ctx` has code, load(*names), logs(), capture(fn, ...), uses(kind, inside),
# write(name, text), read(name) and pytest(...). Every line is sent to the
# page as soon as it is added, so a run stopped for time keeps the lines
# before it.
import ast
import asyncio
import importlib
import inspect
import io
import json
import linecache
import os
import reprlib
import sys
import traceback
from contextlib import redirect_stdout

WORK = "/work"

_repr = reprlib.Repr()
_repr.maxstring = 120
_repr.maxother = 120
_repr.maxlist = 12
_repr.maxdict = 12
_repr.maxset = 12
_repr.maxtuple = 12
_repr.maxlevel = 4


def show(value):
    """A short, readable repr: strings in quotes, long lists cut."""
    try:
        text = _repr.repr(value)
    except Exception:  # a broken __repr__ in the learner's class
        text = f"<{type(value).__name__} object>"
    return text if len(text) <= 300 else text[:297] + "..."


def strict_equal(a, b):
    """== with exact types at every level: 2 is not 2.0 and True is not 1."""
    if type(a) is not type(b):
        return False
    if isinstance(a, (list, tuple)):
        return len(a) == len(b) and all(strict_equal(x, y) for x, y in zip(a, b))
    if isinstance(a, dict):
        return a.keys() == b.keys() and all(strict_equal(a[k], b[k]) for k in a)
    try:
        return bool(a == b)
    except Exception:
        return False


def type_hint(a, b):
    """Why two values that look alike are not equal, when it is their type."""
    if type(a) is not type(b) and not isinstance(a, (list, tuple, dict, set)):
        try:
            if a == b:
                return f" They look equal, but the types differ: expected {type(b).__name__}, got {type(a).__name__}."
        except Exception:
            pass
    return ""


class Learner:
    """Where the learner's code is, for "(your code, line N)"."""

    file = "main.py"

    @classmethod
    def path(cls):
        return f"{WORK}/{cls.file}"


def learner_line(err):
    """The line in the learner's file where `err` happened, or None."""
    if isinstance(err, SyntaxError) and err.filename and err.filename.endswith(Learner.file):
        return err.lineno
    line = None
    for frame in traceback.extract_tb(err.__traceback__):
        if frame.filename == Learner.path():
            line = frame.lineno
    return line


def describe(err):
    """ "ValueError: bad input (your code, line 4)" """
    if isinstance(err, SyntaxError):
        line = learner_line(err)
        where = f" on line {line}" if line else ""
        return f"{type(err).__name__}{where}: {err.msg}"
    text = str(err)
    name = type(err).__name__
    line = learner_line(err)
    base = f"{name}: {text}" if text else name
    return base + (f" (your code, line {line})" if line else "")


class Tester:
    def __init__(self, emit):
        self._emit = emit
        self.results = []

    def _add(self, line):
        line = {"id": f"check-{len(self.results) + 1}", **line}
        self.results.append(line)
        self._emit("line", json.dumps(line))
        return line["ok"]

    def ok(self, cond, label, fail_message=None):
        if cond:
            return self._add({"label": label, "ok": True})
        return self._add({"label": label, "ok": False, "message": fail_message or label})

    def good(self, label, message=None):
        return self._add({"label": label, "ok": True, **({"message": message} if message else {})})

    def fail(self, label, message=None):
        return self._add({"label": label, "ok": False, "message": message or label})

    def info(self, label, text):
        return self._add({"label": label, "ok": True, "info": str(text)})

    def equal(self, actual, expected, label, fail_message=None):
        if strict_equal(actual, expected):
            return self._add({"label": label, "ok": True})
        return self._add(
            {
                "label": label,
                "ok": False,
                "expected": show(expected),
                "got": show(actual),
                "message": fail_message
                or f"Expected {show(expected)}, got {show(actual)}.{type_hint(actual, expected)}",
            }
        )

    eq = equal

    def raises(self, exc_type, fn, *args, label=None, match=None, **kwargs):
        """Calls fn(*args, **kwargs) and expects exc_type. Returns the error, or None."""
        want = exc_type.__name__
        label = label or f"It raises {want}"
        try:
            fn(*args, **kwargs)
        except exc_type as err:
            if match is not None and match not in str(err):
                self._add(
                    {
                        "label": label,
                        "ok": False,
                        "expected": show(match),
                        "got": show(str(err)),
                        "message": f"It raised {want}, but its message should contain {show(match)}. Got {show(str(err))}.",
                    }
                )
                return err
            self._add({"label": label, "ok": True})
            return err
        except Exception as err:  # noqa: BLE001 - the learner's code raised something else
            self._add({"label": label, "ok": False, "message": f"Expected {want}, but it raised {describe(err)}."})
            return None
        self._add({"label": label, "ok": False, "message": f"Expected {want}, but nothing was raised."})
        return None

    def verdict(self, ok, message=None, label="Correct"):
        if ok:
            return self._add({"label": label, "ok": True, **({"message": message} if message else {})})
        return self._add({"label": label, "ok": False, "message": message or "The check failed."})


class Tee(io.TextIOBase):
    """sys.stdout while the checks run: lines go to the page and to ctx.logs()."""

    def __init__(self, emit, logs, prefix=""):
        self._emit = emit
        self._logs = logs
        self._prefix = prefix
        self._buf = ""

    def writable(self):
        return True

    def write(self, text):
        self._buf += text
        while "\n" in self._buf:
            line, self._buf = self._buf.split("\n", 1)
            self._line(line)
        return len(text)

    def flush(self):
        if self._buf:
            self._line(self._buf)
            self._buf = ""

    def _line(self, line):
        self._logs.append(self._prefix + line)
        if len(self._logs) > 500:
            del self._logs[0]
        self._emit("log", self._prefix + line)


class PytestResult:
    """What ctx.pytest() found: each test's outcome, by name."""

    def __init__(self, exit_code, reports, output):
        self.exit_code = exit_code
        self.output = output
        self.tests = reports  # [{name, outcome, message, line}]
        self.passed = [r["name"] for r in reports if r["outcome"] == "passed"]
        self.failed = [r["name"] for r in reports if r["outcome"] == "failed"]
        self.errors = [r["name"] for r in reports if r["outcome"] == "error"]

    @property
    def collected(self):
        return len(self.tests)

    @property
    def ok(self):
        return self.exit_code == 0 and self.collected > 0

    def outcome(self, name):
        for r in self.tests:
            if r["name"] == name or r["name"].startswith(name + "["):
                return r["outcome"]
        return None

    def first_failure(self):
        for r in self.tests:
            if r["outcome"] != "passed" and r["outcome"] != "skipped":
                return r
        return None


class Ctx:
    def __init__(self, code, t, logs, step):
        self.code = code
        self.t = t
        self.step = step
        self._logs = logs
        self._load_failed = False
        self._tree = None

    # files
    def write(self, name, text):
        path = f"{WORK}/{name}"
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        linecache.checkcache(path)

    def read(self, name):
        with open(f"{WORK}/{name}", encoding="utf-8") as f:
            return f.read()

    def logs(self):
        return list(self._logs)

    def show(self, value):
        return show(value)

    def describe(self, err):
        return describe(err)

    def _forget_work_modules(self):
        for name, mod in list(sys.modules.items()):
            f = getattr(mod, "__file__", None) or ""
            if f.startswith(WORK + "/"):
                del sys.modules[name]
        importlib.invalidate_caches()
        linecache.checkcache()

    def load(self, *names, file=None):
        """Imports the learner's module fresh. None (after one red line) when it doesn't load."""
        file = file or Learner.file
        modname = file[:-3].replace("/", ".")
        self._forget_work_modules()
        try:
            mod = importlib.import_module(modname)
        except SyntaxError as err:
            if not self._load_failed:
                self._load_failed = True
                self.t.fail("Your code loads", f"Your code has a {describe(err)}")
            return None
        except Exception as err:  # noqa: BLE001
            if not self._load_failed:
                self._load_failed = True
                self.t.fail("Your code loads", f"Your code raised an error while it loaded: {describe(err)}")
            return None
        for n in names:
            if not hasattr(mod, n):
                if not self._load_failed:
                    self._load_failed = True
                    self.t.fail(
                        f"`{n}` is defined",
                        f"Keep the name `{n}`: the checks look for it. Did you rename or delete it?",
                    )
                return None
        return mod

    def capture(self, fn, *args, **kwargs):
        """Calls fn and returns (result, what it printed)."""
        buf = io.StringIO()
        with redirect_stdout(buf):
            result = fn(*args, **kwargs)
        return result, buf.getvalue()

    async def capture_async(self, fn, *args, **kwargs):
        buf = io.StringIO()
        with redirect_stdout(buf):
            result = await fn(*args, **kwargs)
        return result, buf.getvalue()

    def tree(self):
        if self._tree is None:
            try:
                self._tree = ast.parse(self.code)
            except SyntaxError:
                self._tree = ast.Module(body=[], type_ignores=[])
        return self._tree

    def uses(self, kind, inside=None):
        """True when the learner's code has an `ast` node of this kind (e.g. "ListComp"), in `inside` if named."""
        root = self.tree()
        if inside:
            found = None
            for node in ast.walk(root):
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and node.name == inside:
                    found = node
                    break
            if found is None:
                return False
            root = found
        cls = getattr(ast, kind)
        return any(isinstance(node, cls) for node in ast.walk(root))

    def pytest(self, *files, args=()):
        """Runs pytest on the learner's file (or `files`) and returns a PytestResult."""
        import pytest  # imported in the snapshot

        self._forget_work_modules()
        reports = []

        class Collect:
            def pytest_runtest_logreport(self, report):
                if report.when == "call" or (report.outcome != "passed" and report.when in ("setup", "teardown")):
                    outcome = report.outcome
                    if report.when != "call" and outcome == "failed":
                        outcome = "error"
                    message = None
                    line = None
                    if report.longrepr is not None and outcome != "passed":
                        crash = getattr(report.longrepr, "reprcrash", None)
                        if crash is not None:
                            message = crash.message
                            if crash.path.endswith(Learner.file):
                                line = crash.lineno
                        else:
                            message = str(report.longrepr).strip().splitlines()[-1]
                    reports.append(
                        {
                            "name": report.nodeid.split("::", 1)[-1],
                            "outcome": outcome,
                            "message": message,
                            "line": line,
                        }
                    )

            def pytest_collectreport(self, report):
                if report.failed:
                    crash = getattr(report.longrepr, "reprcrash", None)
                    reports.append(
                        {
                            "name": f"collecting {report.nodeid or 'your file'}",
                            "outcome": "error",
                            "message": crash.message if crash else str(report.longrepr).strip().splitlines()[-1],
                            "line": crash.lineno if crash and crash.path.endswith(Learner.file) else None,
                        }
                    )

        out = io.StringIO()
        old_out, old_err = sys.stdout, sys.stderr
        sys.stdout = sys.stderr = out
        old_path = list(sys.path)
        try:
            code = pytest.main(
                ["-q", "-p", "no:cacheprovider", "--capture=sys", "--color=no", "-W", "ignore::pytest.PytestAssertRewriteWarning", *args, *(files or [Learner.file])],
                plugins=[Collect()],
            )
        finally:
            sys.stdout, sys.stderr = old_out, old_err
            sys.path[:] = old_path
        text = out.getvalue().replace(WORK + "/", "")
        return PytestResult(int(code), reports, text)


async def main(code, files, step_json, emit):
    """Runs one check. `emit(kind, text)` sends a line, a log or the end to the page."""
    step = json.loads(step_json)
    files = json.loads(files)
    logs = []
    t = Tester(emit)
    sys.dont_write_bytecode = True
    os.makedirs(WORK, exist_ok=True)
    os.chdir(WORK)
    if WORK not in sys.path:
        sys.path.insert(0, WORK)
    for name, text in files.items():
        if ".." in name or name.startswith("/") or ":" in name:
            continue
        path = f"{WORK}/{name}"
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)

    spec_ns = {"__name__": "checks"}
    try:
        exec(compile(files.get("checks.py", "def check(ctx, t):\n    pass\n"), "checks.py", "exec"), spec_ns)
    except Exception as err:  # noqa: BLE001
        t.fail("The step's checks load", "".join(traceback.format_exception_only(err)).strip())
        return
    Learner.file = spec_ns.get("FILE", "main.py")
    with open(Learner.path(), "w", encoding="utf-8") as f:
        f.write(code)
    emit("limit", str(spec_ns.get("LIMIT", 5)))

    ctx = Ctx(code, t, logs, step)
    old_out, old_err = sys.stdout, sys.stderr
    sys.stdout = Tee(emit, logs)
    sys.stderr = Tee(emit, logs, "[stderr] ")
    try:
        result = spec_ns["check"](ctx, t)
        if inspect.isawaitable(result):
            await result
    except KeyboardInterrupt:
        # harness/index.mjs interrupts Python when the time is up.
        emit("stopped", "")
    except Exception as err:  # noqa: BLE001 - the learner's code raised during a check
        t.fail("Your code runs", f"Your code raised {describe(err)}")
    finally:
        try:
            sys.stdout.flush()
            sys.stderr.flush()
        finally:
            sys.stdout, sys.stderr = old_out, old_err
    # Tasks the learner started and never awaited: cancel them.
    for task in asyncio.all_tasks() if asyncio._get_running_loop() else []:
        if task is not asyncio.current_task():
            task.cancel()
