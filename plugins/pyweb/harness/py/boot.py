"""Starts the lab's Python (harness/python.mjs runs it with the pack's own
interpreter, `python -I -S boot.py <pack-data> <stack>`).

It imports what the stack needs before a check arrives ("ready"), then waits
for one job, a JSON line on stdin, and runs it with lab.py. Every line it
writes to stdout is JSON: {"type": "line" | "log" | "show" | ...}. One process
runs one job and ends, so nothing a check does can reach the next one.

Imports come from pack-data/modules.bin, one file with every module compiled:
opening a thousand small files takes 10-35 s on Windows with a virus scanner.
"""

import gc
import json
import marshal
import mmap
import os
import sys
import threading
from importlib.machinery import ModuleSpec, SourceFileLoader
from importlib.util import spec_from_file_location

PACK, STACK = sys.argv[1], sys.argv[2]
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.join(PACK, "site")
LIB = os.path.dirname(os.__file__)

# What each stack imports before the job arrives. A check can still import anything else.
COMMON = ["asyncio", "inspect", "linecache", "traceback", "ast", "sqlite3", "runner", "lab"]
STACKS = {
    "plain": [],
    "fastapi": ["fastapi", "fastapi.testclient", "fastapi.security", "jwt", "web"],
    "settings": ["fastapi", "fastapi.testclient", "pydantic_settings", "web"],
    "sql": ["fastapi", "fastapi.testclient", "sqlalchemy", "sqlalchemy.orm", "sqlalchemy.dialects.sqlite", "web"],
    "fulltest": [
        "fastapi", "fastapi.testclient", "fastapi.security", "jwt", "sqlalchemy", "sqlalchemy.orm",
        "sqlalchemy.dialects.sqlite", "pytest", "web",
    ],
    "django": ["djangolab"],
    "djangotest": ["pytest", "djangolab"],
    "alembic": ["sqlalchemy", "sqlalchemy.orm", "sqlalchemy.dialects.sqlite", "alembic.command", "alembic.config", "web"],
    "flask": ["flask", "flask.testing", "web"],
}


class Bundled(SourceFileLoader):
    """A normal source loader whose compiled code comes from modules.bin."""

    def __init__(self, name, path, where):
        super().__init__(name, path)
        self._where = where

    def get_code(self, fullname):
        start, size = self._where
        return marshal.loads(blob[start : start + size])


class Finder:
    @staticmethod
    def find_spec(name, path=None, target=None):
        entry = index.get(name)
        if name in folders:
            # A folder without an __init__.py (opentelemetry): a namespace package.
            spec = ModuleSpec(name, None, is_package=True)
            spec.submodule_search_locations = [os.path.join(SITE, *name.split("."))]
            return spec
        if entry is None:
            return None
        start, size, package, kind, rel = entry
        file = os.path.join(SITE if kind == "site" else LIB, *rel.split("/"))
        return spec_from_file_location(
            name,
            file,
            loader=Bundled(name, file, (start, size)),
            submodule_search_locations=[os.path.dirname(file)] if package else None,
        )


with open(os.path.join(PACK, "modules.idx"), "rb") as f:
    index = marshal.load(f)
folders = {name.rpartition(".")[0] for name in index} - index.keys() - {""}
with open(os.path.join(PACK, "modules.bin"), "rb") as f:
    blob = memoryview(mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ))
sys.meta_path.insert(0, Finder)
sys.dont_write_bytecode = True
sys.path[:] = [HERE, *[p for p in sys.path if p != HERE], SITE]

# stdout is the channel to the harness: keep it, and send everything else to stderr.
channel = os.fdopen(os.dup(1), "w", encoding="utf-8", newline="\n")
os.dup2(2, 1)
lock = threading.Lock()


def emit(kind, value=""):
    text = json.dumps({"type": kind, "value": value}, ensure_ascii=True, default=str)
    with lock:
        channel.write(text + "\n")
        channel.flush()


def main():
    gc.disable()
    for name in [*COMMON, *STACKS.get(STACK, [])]:
        __import__(name)
    import lab

    # What is loaded now stays: leave it out of every later collection (pytest asks for several per run).
    gc.freeze()
    gc.enable()
    emit("ready")
    line = sys.stdin.readline()
    if not line:
        return
    lab.run(json.loads(line), emit)


main()
channel.flush()
os._exit(0)
