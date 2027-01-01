"""Puts the pack together (deps/build-pack.mjs runs it with the full Python):

    python assemble.py <full python folder> <pack-data> <wheel> ...

Unpacks the wheels into site/, leaves out what the lessons never use, compiles
every module into modules.bin, and copies a cut-down Python into python/.
"""

import fnmatch
import marshal
import os
import shutil
import sys
import zipfile

full, out, *wheels = sys.argv[1:]
site = os.path.join(out, "site")
WINDOWS = sys.platform == "win32"

# Never used by the lessons. Paths inside site/, matched with fnmatch (a * also crosses folders).
SKIP_SITE = [
    "*.pyi", "*/py.typed", "*.c", "*.pyx", "*.pxd", "*.h",
    "*.data/*", "*.dist-info/RECORD", "*.dist-info/WHEEL",
    "django/contrib/gis/*", "django/contrib/admindocs/*", "django/contrib/postgres/*",
    "django/contrib/flatpages/*", "django/contrib/sitemaps/*", "django/contrib/syndication/*",
    "django/contrib/redirects/*", "django/contrib/humanize/*",
    "django/contrib/*/static/*", "rest_framework/static/*",
    "django/db/backends/oracle/*", "django/db/backends/mysql/*",
    "django/conf/app_template/*", "django/conf/project_template/*",
    "pygments/lexers/_*_builtins.py", "sqlalchemy/testing/*", "sqlalchemy/ext/mypy/*",
    "sqlalchemy/dialects/oracle/*", "sqlalchemy/dialects/mssql/*", "sqlalchemy/dialects/mysql/*",
    "alembic/testing/*", "greenlet/tests/*", "markupsafe/_speedups.c",
]
# Every language but English.
LOCALE = ["*/locale/*", "django/conf/locale/*/*"]
KEEP_LOCALE = ["django/conf/locale/en/*", "django/conf/locale/__init__.py", "*/locale/en/*"]
# Python lists these folders to find what is in them (commands, migrations, template tags), so their files stay.
LISTED = ["*/management/*", "*/migrations/*", "*/templatetags/*", "alembic/templates/*"]
SKIP_STDLIB = {
    "__pycache__", "site-packages", "idlelib", "tkinter", "turtledemo", "turtle.py", "ensurepip", "venv", "test",
    "pydoc_data", "lib2to3", "__phello__", "_pyrepl", "config-3.14-x86_64-linux-gnu", "lib-dynload-unused",
}
SKIP_DLLS = ["_test*", "_ctypes_test*", "xxlimited*", "_tkinter*", "tcl*", "libtommath*", "winsound*", "zlib1.dll"]


def match(name, patterns):
    return any(fnmatch.fnmatchcase(name, p) for p in patterns)


files = 0
for wheel in sorted(wheels):
    with zipfile.ZipFile(wheel) as z:
        for info in z.infolist():
            name = info.filename
            if info.is_dir() or match(name, SKIP_SITE):
                continue
            if match(name, LOCALE) and not match(name, KEEP_LOCALE):
                continue
            z.extract(info, site)
            files += 1

# The interpreter.
py = os.path.join(out, "python")
if WINDOWS:
    lib_from, lib_to = os.path.join(full, "Lib"), os.path.join(py, "Lib")
else:
    lib_from, lib_to = os.path.join(full, "lib", "python3.14"), os.path.join(py, "lib", "python3.14")


def skip_stdlib(folder, names):
    top = os.path.normpath(folder) == os.path.normpath(lib_from)
    return [
        n for n in names
        if n == "__pycache__" or (top and (n in SKIP_STDLIB or n.startswith("config-"))) or n in ("idle_test",)
        or n.startswith(("_test", "_ctypes_test", "xxlimited", "_tkinter"))
    ]


shutil.copytree(lib_from, lib_to, ignore=skip_stdlib)
if WINDOWS:
    for name in ("python.exe", "python3.dll", "python314.dll", "vcruntime140.dll", "vcruntime140_1.dll", "LICENSE.txt"):
        shutil.copy2(os.path.join(full, name), py)
    shutil.copytree(
        os.path.join(full, "DLLs"), os.path.join(py, "DLLs"),
        ignore=lambda _, names: [n for n in names if match(n, SKIP_DLLS)],
    )
else:
    os.makedirs(os.path.join(py, "bin"))
    shutil.copy2(os.path.join(full, "bin", "python3.14"), os.path.join(py, "bin"))
    # A build with a shared libpython needs it beside the program.
    for name in os.listdir(os.path.join(full, "lib")):
        if name.startswith("libpython3.14"):
            shutil.copy2(os.path.join(full, "lib", name), os.path.join(py, "lib"))

# Every module, compiled, in one file.
index = {}
blob = bytearray()


def bundle(root, kind):
    for folder, dirs, names in os.walk(root):
        dirs[:] = sorted(d for d in dirs if not d.endswith(".dist-info") and d not in ("lib-dynload", "__pycache__"))
        for name in sorted(names):
            if not name.endswith(".py"):
                continue
            path = os.path.join(folder, name)
            rel = os.path.relpath(path, root).replace(os.sep, "/")
            parts = rel[:-3].split("/")
            package = parts[-1] == "__init__"
            if package:
                parts.pop()
            if not parts or not all(p.isidentifier() for p in parts):
                continue
            with open(path, "rb") as f:
                source = f.read()
            try:
                code = compile(source, f"{kind}/{rel}", "exec", dont_inherit=True)
            except SyntaxError:
                continue
            data = marshal.dumps(code)
            index[".".join(parts)] = (len(blob), len(data), package, kind, rel)
            blob.extend(data)
            if kind == "site" and not match(rel, LISTED):
                os.remove(path)


bundle(lib_to, "lib")
bundle(site, "site")
with open(os.path.join(out, "modules.bin"), "wb") as f:
    f.write(blob)
with open(os.path.join(out, "modules.idx"), "wb") as f:
    marshal.dump(index, f)
for folder, dirs, names in os.walk(site, topdown=False):
    if not os.listdir(folder):
        os.rmdir(folder)
print(f"[pyweb pack] {len(index)} modules in {len(blob) / 1e6:.1f} MB, from {files} files")
