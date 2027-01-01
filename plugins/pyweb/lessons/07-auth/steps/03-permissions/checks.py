import time

STACK = "fastapi"


def check(ctx, t):
    m = ctx.app("admin", "APPLICATIONS")
    if not m:
        return
    import accounts
    import jwt
    from fastapi import Depends, FastAPI

    c = ctx.client(m.app)

    def auth(name):
        token = jwt.encode({"sub": name, "exp": int(time.time()) + 600}, accounts.SECRET, algorithm="HS256")
        return {"Authorization": f"Bearer {token}"}

    res = c.get("/applications/1", headers=auth("asha"))
    if t.status(res, 200, "The owner reads their application"):
        t.equal(ctx.body(res)["job"], "Backend developer", "It is the right one")
    missing = c.get("/applications/99", headers=auth("asha"))
    other = c.get("/applications/2", headers=auth("asha"))
    t.status(missing, 404, "An id that doesn't exist is a 404")
    t.status(other, 404, "Somebody else's application is a 404 too")
    t.equal(ctx.body(other), ctx.body(missing), "Nobody can tell the two apart", "A different message confirms that the row exists.")
    t.status(c.get("/applications/2", headers=auth("meera")), 200, "An admin reads every application")
    t.status(c.get("/applications/1"), 401, "Without a token it is a 401")

    t.status(c.get("/admin/users", headers=auth("meera")), 200, "An admin sees the users")
    t.status(c.get("/admin/users", headers=auth("asha")), 403, "For a user, /admin/users is a 403")
    t.status(c.get("/admin/users"), 401, "Without a token, /admin/users is a 401")
    t.status(c.delete("/admin/applications/2", headers=auth("asha")), 403, "For a user, deleting is a 403")
    t.ok(2 in m.APPLICATIONS, "And nothing was deleted", "The row is gone: the check ran too late.")
    t.status(c.delete("/admin/applications/2", headers=auth("meera")), 204, "An admin can delete")

    # A route somebody adds to the router next year.
    later = FastAPI()
    m.admin.add_api_route("/next-year", lambda: "secret", methods=["GET"])
    later.include_router(m.admin)
    t.status(ctx.client(later).get("/admin/next-year", headers=auth("asha")), 403,
             "A new route on the admin router is protected as well", "Put the check on the router, not on each route.")

    if not hasattr(m, "require_role"):
        t.fail("require_role(role) builds the check", "There is no function require_role yet: it takes a role and returns a dependency.")
        return
    other_role = FastAPI()
    other_role.add_api_route("/x", lambda: "ok", methods=["GET"], dependencies=[Depends(m.require_role("user"))])
    c2 = ctx.client(other_role)
    t.equal((c2.get("/x", headers=auth("asha")).status_code, c2.get("/x", headers=auth("meera")).status_code), (200, 403),
            'require_role("user") lets a user in and not an admin', "The role is the function's argument, not a fixed word.")
