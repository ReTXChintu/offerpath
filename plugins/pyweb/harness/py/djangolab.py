"""`ctx` for the Django steps: a small project around the learner's files.

The project is the one `startproject config` and `startapp jobs` make, with
the settings in BASE. Django is set up before the check arrives, without the
app; `ctx.project()` then installs the app as Django's own test tools do and
makes its tables in an in-memory SQLite database.
"""

import inspect
import io
import logging
import os
import sys
from contextlib import contextmanager

import django
from django.conf import settings

import lab
import runner
from web_sent import Sent

BASE = {
    "SECRET_KEY": "only-for-this-lab-0123456789-0123456789-0123456789",
    "DEBUG": False,
    "ALLOWED_HOSTS": ["testserver", "localhost"],
    "INSTALLED_APPS": [
        "django.contrib.admin",
        "django.contrib.auth",
        "django.contrib.contenttypes",
        "django.contrib.sessions",
        "django.contrib.messages",
        "rest_framework",
    ],
    "MIDDLEWARE": [
        "django.middleware.security.SecurityMiddleware",
        "django.contrib.sessions.middleware.SessionMiddleware",
        "django.middleware.common.CommonMiddleware",
        "django.middleware.csrf.CsrfViewMiddleware",
        "django.contrib.auth.middleware.AuthenticationMiddleware",
        "django.contrib.messages.middleware.MessageMiddleware",
        "django.middleware.clickjacking.XFrameOptionsMiddleware",
    ],
    "ROOT_URLCONF": "config.urls",
    "TEMPLATES": [
        {
            "BACKEND": "django.template.backends.django.DjangoTemplates",
            "DIRS": [],
            "APP_DIRS": True,
            "OPTIONS": {
                "context_processors": [
                    "django.template.context_processors.request",
                    "django.contrib.auth.context_processors.auth",
                    "django.contrib.messages.context_processors.messages",
                ]
            },
        }
    ],
    "DATABASES": {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}},
    "PASSWORD_HASHERS": ["django.contrib.auth.hashers.MD5PasswordHasher"],  # fast, for tests only
    "STATIC_URL": "static/",
    "USE_TZ": True,
    "TIME_ZONE": "UTC",
    "LOGGING_CONFIG": None,
}

settings.configure(**BASE)
logging.getLogger("django").addHandler(logging.NullHandler())
logging.getLogger("django").propagate = False
django.setup()

from django.apps import apps  # noqa: E402 - Django has to be set up first
from django.contrib import admin  # noqa: E402, F401
from django.core.management import call_command  # noqa: E402
from django.db import connection  # noqa: E402
from django.test import Client, TestCase, override_settings  # noqa: E402, F401
from django.test.utils import CaptureQueriesContext, setup_test_environment  # noqa: E402
from django.urls import clear_url_caches  # noqa: E402
from rest_framework import permissions, routers, serializers, throttling, viewsets  # noqa: E402, F401
from rest_framework.test import APIClient  # noqa: E402

setup_test_environment(debug=False)
with connection.schema_editor() as _editor:
    for _model in apps.get_models():
        if _model._meta.managed and not _model._meta.proxy:
            _editor.create_model(_model)

URLS = "from django.urls import path\n\nurlpatterns = []\n"


class Server:
    """Django's client, with an exception in a view as a 500 that remembers it."""

    def __init__(self, ctx, inner):
        self._ctx = ctx
        self.inner = inner

    def __getattr__(self, name):
        value = getattr(self.inner, name)
        if name not in ("get", "post", "put", "patch", "delete", "options", "head"):
            return value

        def send(path, *args, **kwargs):
            try:
                res = value(path, *args, **kwargs)
            except (Exception, SystemExit) as err:
                from django.http import HttpResponse

                res = HttpResponse("Server Error", status=500)
                res.lab_error = f"your code raised {lab.describe(err)}"
            shown = getattr(res, "lab_error", None) or lab.body(res)
            self._ctx.show_json(f"{name.upper()} {path}", shown, res.status_code)
            return res

        return send


class DjangoCtx(lab.Ctx):
    _installed = False

    def _forget_work_modules(self):
        """A model class can be registered only once: keep the models, load the rest again."""
        kept = ("models", "apps", "migrations")
        names = {
            n: m for n, m in sys.modules.items()
            if "." in n and n.rsplit(".", 1)[1] in kept and getattr(m, "__file__", None) and lab.inside(m.__file__)
        }
        packages = {n.split(".")[0]: sys.modules[n.split(".")[0]] for n in names if n.split(".")[0] in sys.modules}
        super()._forget_work_modules()
        if self._installed:
            sys.modules.update(packages)
            sys.modules.update(names)
            # `from jobs import views` reads the package's attribute first: drop the old modules there too.
            for package, mod in packages.items():
                for name, value in list(vars(mod).items()):
                    if inspect.ismodule(value) and f"{package}.{name}" not in names:
                        delattr(mod, name)
        clear_url_caches()

    def project(self, tables=True, **options):
        """Installs the app `jobs` and makes its tables. False after one red line."""
        for name, text in (("jobs/__init__.py", ""), ("config/__init__.py", ""), ("config/urls.py", URLS)):
            if not os.path.exists(os.path.join(runner.WORK, name)):
                self.write(name, text)
        try:
            override_settings(INSTALLED_APPS=[*BASE["INSTALLED_APPS"], "jobs"], **options).enable()
            self._installed = True
            if tables:
                self.make_tables()
        except SyntaxError as err:
            self.t.fail("Your code loads", f"Your code has a {lab.describe(err)}")
            return False
        except Exception as err:
            self.t.fail("Your code loads", f"Your code raised an error while it loaded: {lab.describe(err)}")
            return False
        return True

    def make_tables(self):
        with connection.schema_editor() as editor:
            for model in apps.get_app_config("jobs").get_models():
                if model._meta.managed and not model._meta.proxy:
                    editor.create_model(model)

    def settings(self, **options):
        override_settings(**options).enable()
        clear_url_caches()

    def manage(self, *args, **options):
        """Runs a manage.py command and returns what it printed."""
        out = io.StringIO()
        call_command(*args, stdout=out, stderr=out, no_color=True, **options)
        return out.getvalue()

    def client(self, **options):
        return Server(self, Client(**options))

    def api(self, **options):
        return Server(self, APIClient(**options))

    @contextmanager
    def queries(self, show=None):
        """Collects the SQL sent inside the block."""
        sent = Sent()
        with CaptureQueriesContext(connection) as captured:
            try:
                yield sent
            finally:
                sent.all = [" ".join(q["sql"].split()) for q in captured.captured_queries]
                if show:
                    self.show_text(
                        f"{show}: {len(sent.all)} queries\n" + "\n".join(s[:200] for s in sent.all[:12])
                    )
