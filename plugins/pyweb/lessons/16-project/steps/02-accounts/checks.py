import time

STACK = "fulltest"
FILE = "auth.py"
LIMIT = 10


def check(ctx, t):
    if not ctx.load("router", "get_current_user", "CurrentUser"):
        return
    m = ctx.load("app", file="main.py")
    if not m:
        return
    import config
    import db
    import jwt
    import models
    from sqlalchemy.orm import Session

    db.Base.metadata.create_all(db.engine)
    c = ctx.client(m.app)
    signup = lambda email, password="monsoon-42": c.post("/signup", json={"email": email, "password": password})
    login = lambda email, password="monsoon-42": c.post("/token", data={"username": email, "password": password})

    res = signup("Asha@Example.test")
    if not t.status(res, 201, "POST /signup creates an account"):
        return
    t.equal(ctx.body(res), {"id": 1, "email": "asha@example.test"}, "The answer is the id and the email, in lower case")
    with Session(db.engine) as s:
        stored = s.get(models.User, 1).password_hash
    t.ok(stored and "monsoon-42" not in stored, "The password is stored as a hash", "The database has the password as plain text.")
    t.status(signup("asha@example.test"), 409, "The same email again is a 409")
    t.status(signup("ASHA@example.TEST"), 409, "Also in capitals")
    t.status(signup("ravi@example.test", "short"), 422, "A short password is a 422")
    t.status(signup("ravi@example.test", "filter-coffee"), 201, "After a refused one, another sign-up still works")

    res = login("asha@example.test")
    if not t.status(res, 200, "POST /token accepts the right password"):
        return
    token = (ctx.body(res) or {}).get("access_token") or ""
    t.equal(str(ctx.body(res).get("token_type", "")).lower(), "bearer", "It is a bearer token")
    try:
        claims = jwt.decode(token, config.SECRET, algorithms=["HS256"], options={"verify_sub": False})
    except jwt.InvalidTokenError as err:
        t.fail("The token is signed with SECRET", f"It can't be read: {type(err).__name__}: {err}")
        return
    t.equal(claims.get("sub"), "1", "sub is the user's id, as text", f"It is {claims.get('sub')!r}. The standard wants a text, and an email can change.")
    left = (claims.get("exp", 0) - time.time()) / 60
    t.ok(29 < left < 31, "It expires in 30 minutes", "It has no exp." if "exp" not in claims else f"It expires in {left:.0f} minutes.")
    t.status(login("ASHA@example.test"), 200, "The email can be typed in capitals")
    for label, res in (("A wrong password", login("asha@example.test", "filter-coffee")), ("An unknown email", login("meera@example.test"))):
        if t.status(res, 401, f"{label} is a 401"):
            t.ok(res.headers.get("www-authenticate", "").lower().startswith("bearer"), f"{label}: with WWW-Authenticate: Bearer")

    use = lambda value: c.get("/jobs", headers={"Authorization": f"Bearer {value}"})
    t.status(use(token), 200, "The token opens /jobs")
    c.post("/jobs", json={"title": "Backend", "company": "Acme"}, headers={"Authorization": f"Bearer {token}"})
    with Session(db.engine) as s:
        job = s.get(models.Job, 1)
        t.equal(job.owner_id if job else None, 1, "A new job belongs to the user of the token")
    soon = int(time.time()) + 600
    sign = lambda key=config.SECRET, **claims: jwt.encode(claims, key, algorithm="HS256")
    for label, value in (
        ("garbage", "garbage"), ("a foreign signature", sign("another-key-0123456789-0123456789-01", sub="1", exp=soon)),
        ("an expired token", sign(sub="1", exp=soon - 1200)), ("a token that never expires", sign(sub="1")),
        ("a subject that is no id", sign(sub="asha", exp=soon)), ("a user who doesn't exist", sign(sub="99", exp=soon)),
    ):
        t.status(use(value), 401, f"/jobs with {label} is a 401")
    t.status(c.get("/jobs"), 401, "/jobs without a token is a 401")
