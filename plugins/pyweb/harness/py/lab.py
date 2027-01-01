"""Runs one check of the Python web plugin.

It builds on the Python plugin's own runner.py (the copy beside this file is
kept the same by deps/harness.test.mjs): the tester `t`, readable values, the
learner's line in every error, and pytest. What is different here:

- a real Python process instead of WebAssembly, so the work folder is a real
  one, and threads work;
- an editor buffer can hold several files, each after a line
  `# ==== file: jobs/models.py ====`. Each file is written with blank lines in
  front, so a line number is always the editor's own;
- `given.py` in a step's folder holds the files the step gives, the same way;
- a step's checks.py names its STACK (boot.py), and `ctx` is the stack's own
  (web.py for FastAPI and Flask, djangolab.py for Django).
"""

import asyncio
import importlib
import inspect
import linecache
import os
import re
import sys
import threading
import time
import traceback
from collections import deque

import runner

MARKER = re.compile(r"^# ==== file: ([\w./-]+) ====[ \t]*$", re.M)
KEEP_ENV = {"SYSTEMROOT", "WINDIR", "LANG", "LC_CTYPE"}
MEMORY_MB = 700
HARD_LIMIT = 90


def split_files(text, default):
    """The buffer's files, as {name: text}, with each line kept at its number in the buffer."""
    marks = list(MARKER.finditer(text))
    if not marks:
        return {default: text}
    files = {}
    head = text[: marks[0].start()]
    if head.strip():
        files[default] = head
    for i, m in enumerate(marks):
        end = marks[i + 1].start() if i + 1 < len(marks) else len(text)
        files[m[1]] = "\n" * text.count("\n", 0, m.end()) + text[m.end() :][: end - m.end()]
    return files


def inside(path):
    return os.path.normcase(os.path.abspath(path)).startswith(os.path.normcase(runner.WORK) + os.sep)


def relative(path):
    return os.path.relpath(path, runner.WORK).replace(os.sep, "/")


def learner_line(err):
    """The learner's line an error came from: the deepest frame in their own files."""
    if isinstance(err, SyntaxError) and err.filename and inside(err.filename):
        return err.lineno if relative(err.filename) in Lab.mine else None
    line = None
    for frame in traceback.extract_tb(err.__traceback__):
        if inside(frame.filename) and relative(frame.filename) in Lab.mine:
            line = frame.lineno
    if line is None and err.__cause__ is not None:
        return learner_line(err.__cause__)
    return line


runner.learner_line = learner_line
describe = runner.describe
show = runner.show


class Lab:
    """The files the learner wrote, so that a line in a given file is never called "your code"."""

    mine = set()


class Tester(runner.Tester):
    def status(self, res, want, label, why=None):
        """A response's status code, with the body (or the error behind a 500) in the message."""
        got = res.status_code
        if got == want:
            return self._add({"label": label, "ok": True})
        error = getattr(res, "lab_error", None)
        body = error or body_text(res)
        return self._add(
            {
                "label": label,
                "ok": False,
                "expected": str(want),
                "got": str(got),
                "message": f"Expected status {want}, got {got}"
                + (f": {body}" if body else "")
                + ("" if body.endswith((".", "!", "?")) else ".")
                + (f" {why}" if why else ""),
            }
        )


def body_text(res):
    try:
        text = res.text if isinstance(getattr(res, "text", None), str) else res.content.decode("utf-8", "replace")
    except Exception:
        return ""
    text = " ".join(text.split())
    return text if len(text) <= 300 else text[:297] + "..."


def body(res):
    """The JSON body, or the text when it isn't JSON: never an error."""
    try:
        return res.json()
    except Exception:
        return body_text(res)


class Ctx(runner.Ctx):
    def __init__(self, code, t, logs, step, emit):
        super().__init__(code, t, logs, step)
        self._emit = emit
        self._shown = 0
        self.body = body

    def _forget_work_modules(self):
        for name, mod in list(sys.modules.items()):
            file = getattr(mod, "__file__", None)
            if file and inside(file):
                del sys.modules[name]
        importlib.invalidate_caches()
        linecache.checkcache()

    def show_json(self, title, value, status=None):
        """A block in the output panel."""
        if self._shown < 12:
            self._shown += 1
            self._emit("show", {"type": "json", "title": title, "status": status, "value": value})

    def show_text(self, text, tone="info"):
        if self._shown < 12:
            self._shown += 1
            self._emit("show", {"type": "text", "tone": tone, "text": text})

    def pytest(self, *files, args=()):
        result = super().pytest(
            *files, args=[f"--rootdir={runner.WORK}", "-c", os.path.join(runner.WORK, "pytest.ini"), *args]
        )
        result.output = result.output.replace(runner.WORK + os.sep, "").replace(runner.WORK, "")
        return result

    def tests_pass(self, result, label="Your tests pass on the given code"):
        """One line for the learner's own test run: green, or the first test that isn't."""
        if result.ok:
            return self.t.good(label, f"{len(result.passed)} passed")
        bad = result.first_failure()
        if bad is None:
            return self.t.fail(label, "pytest found no tests: a test function's name starts with test_.")
        where = f" (your code, line {bad['line']})" if bad["line"] else ""
        return self.t.fail(label, f"{bad['name']}: {bad['message'] or bad['outcome']}{where}")

    def notices(self, label, name, find, replace, *tests):
        """Plants a mistake in a given file and expects the learner's tests to go red."""
        text = self.read(name)
        if text.count(find) != 1:
            raise RuntimeError(f"the mistake for {label!r} can't be planted: found {text.count(find)} times")
        self.write(name, text.replace(find, replace))
        try:
            result = self.pytest(*tests, args=["-x"])
        finally:
            self.write(name, text)
        return self.t.ok(
            not result.ok and result.collected > 0,
            label,
            "Your tests stay green with this mistake in the code, so they would not catch it.",
        )

    def settle(self, awaitable, seconds=3):
        """Runs a coroutine on a fresh event loop, with a limit."""

        async def go():
            return await asyncio.wait_for(awaitable, seconds)

        return asyncio.run(go())


def allow_only_home(work):
    """No other computer, no other program, no file outside the run's own folder."""
    home = {"127.0.0.1", "::1", "localhost", "", None, "0.0.0.0", "testserver"}
    root = os.path.normcase(os.path.dirname(work))

    def outside(path):
        if isinstance(path, int):
            return False
        try:
            full = os.path.normcase(os.path.abspath(os.fsdecode(path)))
        except (TypeError, ValueError):
            return False
        return not full.startswith(root) and full not in (os.path.normcase(os.devnull), r"\\.\nul")

    def hook(event, args):
        if event == "socket.connect":
            address = args[1]
            if isinstance(address, tuple) and address[0] not in home:
                raise PermissionError(f"The lab is offline: your code tried to reach {address[0]}.")
        elif event == "socket.getaddrinfo":
            host = args[0].decode() if isinstance(args[0], bytes) else args[0]
            if host not in home:
                raise PermissionError(f"The lab is offline: your code tried to look up {host}.")
        elif event in ("subprocess.Popen", "os.system", "os.startfile", "os.posix_spawn", "os.exec"):
            raise PermissionError("Your code can't start other programs in this lab.")
        elif event == "open":
            path, mode, flags = args
            writes = any(c in mode for c in "wax+") if isinstance(mode, str) else bool((flags or 0) & 3)
            if writes and outside(path):
                raise PermissionError("Your code can only write files in its own folder in this lab.")
        elif event in ("os.remove", "os.rmdir", "shutil.rmtree", "os.rename"):
            if outside(args[0]):
                raise PermissionError("Your code can only change files in its own folder in this lab.")

    sys.addaudithook(hook)


def memory_meter():
    """A function that gives this process's own memory in MB, or None where it can't be asked cheaply."""
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        class Counters(ctypes.Structure):
            _fields_ = [("cb", wintypes.DWORD), ("faults", wintypes.DWORD)] + [
                (n, ctypes.c_size_t) for n in ("peak_ws", "ws", "a", "b", "c", "d", "pagefile", "peak_pagefile")
            ]

        counters = Counters()
        counters.cb = ctypes.sizeof(Counters)
        k32 = ctypes.windll.kernel32
        k32.GetCurrentProcess.restype = wintypes.HANDLE
        k32.K32GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD]
        me, where = k32.GetCurrentProcess(), ctypes.byref(counters)

        def read():
            k32.K32GetProcessMemoryInfo(me, where, counters.cb)
            return counters.pagefile / 1e6

        return read
    if os.path.exists("/proc/self/statm"):
        page = os.sysconf("SC_PAGE_SIZE")

        def read():
            with open("/proc/self/statm", encoding="ascii") as f:
                return int(f.read().split()[1]) * page / 1e6

        return read
    return lambda: None


def watch(seconds, emit):
    """Ends the process when the time is up or the memory is gone, and says where the code was.

    The time is the code's own: on a busy computer a check gets little of the
    processor and isn't stopped for that. Past the limit it is stopped once it
    has used that much processor time (an endless loop) or has done nothing
    for a second (a wait that never ends), and in any case at HARD_LIMIT.
    """
    started = time.monotonic()
    begin = time.process_time()

    def where():
        for frame in sys._current_frames().values():
            while frame is not None:
                if inside(frame.f_code.co_filename) and relative(frame.f_code.co_filename) in Lab.mine:
                    return frame.f_lineno
                frame = frame.f_back
        return None

    def over(history):
        wall = time.monotonic() - started
        if wall < seconds:
            return False
        idle = len(history) == history.maxlen and history[-1] - history[0] < 0.05
        return idle or time.process_time() - begin >= seconds or wall >= HARD_LIMIT

    def loop():
        memory_mb = memory_meter()
        history = deque(maxlen=10)  # processor time used, for the last second
        while True:
            history.append(time.process_time())
            if over(history):
                line = where()
                emit("stopped", {"line": line})
                os._exit(0)
            used = memory_mb()
            if used is not None and used > MEMORY_MB:
                emit("memory", {"limit": MEMORY_MB, "line": where()})
                os._exit(0)
            time.sleep(0.1)

    threading.Thread(target=loop, daemon=True, name="lab-watch").start()


def run(job, emit):
    step = job["step"]
    extra = job["files"]
    work = os.path.join(job["workDir"], "app")
    temp = os.path.join(job["workDir"], "tmp")
    os.makedirs(work, exist_ok=True)
    os.makedirs(temp, exist_ok=True)
    # Node adds a few of the computer's own variables to every process it starts on Windows.
    for name in list(os.environ):
        if name.upper() not in KEEP_ENV and not name.startswith("PYTHON"):
            del os.environ[name]
    for name in ("TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE"):
        os.environ[name] = temp
    os.chdir(work)
    sys.path.insert(0, work)
    runner.WORK = work

    lines = []

    def send(kind, text):
        if kind == "line":
            lines.append(text)
        emit(kind, text)

    t = Tester(send)
    spec = {"__name__": "checks"}
    try:
        exec(compile(extra["checks.py"], "checks.py", "exec"), spec)
    except Exception as err:
        t.fail("The step's checks load", "".join(traceback.format_exception_only(err)).strip())
        emit("done")
        return
    main_file = spec.get("FILE", "main.py")
    runner.Learner.file = main_file

    files = {}
    if "given.py" in extra:
        files.update(split_files(extra["given.py"], "given.py"))
    mine = split_files(job["code"], main_file)
    Lab.mine = {name for name in mine if ".." not in name and not name.startswith("/")}
    files.update({name: mine[name] for name in Lab.mine})
    files.setdefault("pytest.ini", "[pytest]\naddopts = -p no:cacheprovider\n")
    for name, text in files.items():
        path = os.path.join(work, *name.split("/"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
    missing = [n for n in spec.get("FILES", []) if n not in files]
    if missing:
        t.fail("Every file is there", f"Keep the line that starts the file {missing[0]}: # ==== file: {missing[0]} ====")
        emit("done")
        return

    allow_only_home(work)
    seconds = spec.get("LIMIT", 6)
    emit("limit", seconds)
    watch(seconds, emit)

    logs = []
    make = Ctx
    stack = job["stack"]
    if stack.startswith("django"):
        from djangolab import DjangoCtx as make
    elif stack != "plain":
        from web import WebCtx as make
    ctx = make(job["code"], t, logs, step, emit)
    sys.stdout = runner.Tee(emit, logs)
    sys.stderr = runner.Tee(emit, logs, "[stderr] ")
    try:
        result = spec["check"](ctx, t)
        if inspect.isawaitable(result):
            asyncio.run(result)
    except (Exception, SystemExit) as err:
        t.fail("Your code runs", f"Your code raised {describe(err)}")
        if learner_line(err) is None:
            # Not the learner's line: keep the whole story for the output panel.
            ctx.show_text("".join(traceback.format_exception(err))[-3000:], "info")
    sys.stdout.flush()
    sys.stderr.flush()
    emit("done")
