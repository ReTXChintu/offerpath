import time

STACK = "fastapi"


def check(ctx, t):
    m = ctx.app("get_current_user")
    if not m:
        return
    import accounts
    import jwt

    c = ctx.client(m.app)
    soon = int(time.time()) + 600

    def me(token=None):
        return c.get("/me", headers={"Authorization": f"Bearer {token}"} if token is not None else {})

    def sign(key=accounts.SECRET, algorithm="HS256", **claims):
        return jwt.encode(claims, key, algorithm=algorithm)

    res = me(sign(sub="asha", exp=soon))
    if t.status(res, 200, "A good token is a 200"):
        t.equal(ctx.body(res), {"username": "asha", "role": "user"}, "And /me is the right user")

    def refused(token, label, why=None):
        res = me(token)
        if t.status(res, 401, label, why):
            t.ok(res.headers.get("www-authenticate", "").lower().startswith("bearer"), f"{label}, with WWW-Authenticate",
                 "The 401 should carry the header WWW-Authenticate: Bearer.")

    refused(None, "No token is a 401")
    refused("garbage", "A garbage token is a 401")
    refused(sign(key="another-key-0123456789-0123456789-01", sub="asha", exp=soon), "A foreign signature is a 401")
    refused(jwt.encode({"sub": "asha", "exp": soon}, None, algorithm="none"), "An unsigned token is a 401")
    refused(sign(algorithm="HS512", sub="asha", exp=soon), "An algorithm you didn't name is a 401",
            "Accept HS256 only.")
    refused(sign(sub="asha", exp=soon - 1200), "An expired token is a 401")
    refused(sign(sub="asha"), "A token that never expires is a 401", "By default a missing exp is accepted.")
    refused(sign(exp=soon), "A token without a user is a 401")
    refused(sign(sub="nobody", exp=soon), "A user who doesn't exist is a 401")
    refused(sign(sub="old", exp=soon), "A user who was switched off is a 401", "The token is older than the decision.")
