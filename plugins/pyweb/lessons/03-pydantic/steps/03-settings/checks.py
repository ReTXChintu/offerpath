import os

from pydantic import SecretStr, ValidationError

STACK = "settings"
FILE = "config.py"
SECRET = "kept-out-of-every-log-0123456789abcdef"
GOOD = {"TRACKER_DATABASE_URL": "postgresql://db/tracker", "TRACKER_JWT_SECRET": SECRET}


def check(ctx, t):
    def env(**more):
        for name in [n for n in os.environ if n.upper().startswith("TRACKER_")]:
            del os.environ[name]
        os.environ.update({**GOOD, **more})

    env()
    m = ctx.load("Settings", "get_settings")
    if not m:
        return
    s = m.Settings()
    t.equal(s.database_url, GOOD["TRACKER_DATABASE_URL"], "database_url comes from TRACKER_DATABASE_URL")
    t.equal((s.token_minutes, s.debug, s.allowed_origins), (30, False, []), "The other three have defaults")
    env(TRACKER_TOKEN_MINUTES="5", TRACKER_DEBUG="false", TRACKER_ALLOWED_ORIGINS='["https://a.test", "https://b.test"]')
    s = m.Settings()
    t.equal(s.token_minutes, 5, "The text 5 becomes the number 5")
    t.equal(s.debug, False, "The text false is False", "Any text that isn't empty counts as true in Python.")
    t.equal(s.allowed_origins, ["https://a.test", "https://b.test"], "The JSON list becomes a list")
    t.ok(SECRET not in f"{s!r} {s} {s.jwt_secret}", "The secret is not in a print or a log",
         f"Printing the settings shows the secret: {ctx.show(s.jwt_secret)}")
    t.ok(isinstance(s.jwt_secret, SecretStr) and s.jwt_secret.get_secret_value() == SECRET,
         "The app can still read the secret", "get_secret_value() should return the whole secret.")

    def fails(label, field, drop=None, **more):
        env(**more)
        if drop:
            del os.environ[drop]
        try:
            m.Settings()
        except ValidationError as err:
            names = [str(e["loc"][0]).lower() for e in err.errors()]
            t.ok(any(field in n for n in names), label, f"The error is about {names}, not about {field}.")
        else:
            t.fail(label, "The settings were built without an error. The mistake would show up later, somewhere else.")

    fails("A missing database_url stops the start", "database_url", drop="TRACKER_DATABASE_URL")
    fails("A short secret stops the start", "jwt_secret", TRACKER_JWT_SECRET="short")
    fails("token_minutes=0 stops the start", "token_minutes", TRACKER_TOKEN_MINUTES="0")
    fails("token_minutes=soon stops the start", "token_minutes", TRACKER_TOKEN_MINUTES="soon")
    env()
    t.ok(m.get_settings() is m.get_settings(), "get_settings() builds the settings once",
         "Two calls gave two objects: every request would read the environment again.")
