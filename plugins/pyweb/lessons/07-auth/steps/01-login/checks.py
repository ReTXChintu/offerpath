import time

STACK = "fastapi"


def check(ctx, t):
    m = ctx.app()
    if not m:
        return
    import accounts
    import jwt

    calls = []
    real = accounts.verify_password

    def counted(password, password_hash):
        calls.append(password_hash)
        return real(password, password_hash)

    # Also under the name the learner may have imported it by.
    accounts.verify_password = counted
    if getattr(m, "verify_password", None) is real:
        m.verify_password = counted
    c = ctx.client(m.app)

    def login(username, password):
        calls.clear()
        return c.post("/token", data={"username": username, "password": password})

    res = login("asha", "monsoon-42")
    if t.status(res, 200, "The right password is a 200", "The client sends a form, not JSON."):
        body = ctx.body(res)
        t.equal(str(body.get("token_type", "")).lower(), "bearer", "token_type is bearer")
        try:
            claims = jwt.decode(body.get("access_token") or "", accounts.SECRET, algorithms=["HS256"])
        except jwt.InvalidTokenError as err:
            t.fail("The token is signed with SECRET", f"It can't be read: {type(err).__name__}: {err}")
        else:
            t.equal(claims.get("sub"), "asha", "sub is the username")
            left = claims.get("exp", 0) - time.time()
            t.ok(14 * 60 < left < 16 * 60, "It expires in 15 minutes",
                 "It has no exp: it would be valid for ever." if "exp" not in claims else f"It expires in {left / 60:.0f} minutes.")
            t.ok(not {"password", "password_hash"} & set(claims), "No password is in the token",
                 "Anyone can read a JWT: it is signed, not encrypted.")
    wrong = login("asha", "monsoon-43")
    t.status(wrong, 401, "A wrong password is a 401")
    unknown = login("nobody", "monsoon-42")
    checks_for_unknown = len(calls)
    t.status(unknown, 401, "An unknown user is a 401")
    t.equal(ctx.body(unknown), ctx.body(wrong), "Both get the same answer", "The two messages tell an attacker which accounts exist.")
    t.ok(all(r.headers.get("www-authenticate", "").lower().startswith("bearer") for r in (wrong, unknown)),
         "The 401 has the header WWW-Authenticate: Bearer")
    t.equal(checks_for_unknown, 1, "An unknown user costs one password check too",
            f"{checks_for_unknown} checks ran: the answer comes back faster, and that can be measured.")
    res = login("nobody", "nobody knows this one")
    t.status(res, 401, "Nobody can log in with the dummy password")
