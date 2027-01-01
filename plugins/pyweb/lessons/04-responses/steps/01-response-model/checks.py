import json

STACK = "fastapi"
PUBLIC = ["created_at", "email", "id", "name"]


def check(ctx, t):
    m = ctx.app()
    if not m:
        return
    c = ctx.client(m.app)
    asha = {"id": 1, "email": "asha@example.test", "name": "Asha", "created_at": "2026-11-05T09:30:00Z"}

    def public(res, status, label, pick=lambda b: b):
        if not t.status(res, status, f"{label} works"):
            return
        text = json.dumps(ctx.body(res))
        leaked = [k for k in ("password_hash", "is_banned", "scrypt") if k in text]
        t.ok(not leaked, f"{label} keeps the private fields inside", f"The answer contains {', '.join(leaked)}.")
        got = pick(ctx.body(res))
        t.equal(sorted(got) if isinstance(got, dict) else got, PUBLIC, f"{label} has exactly the public fields")

    res = c.get("/users/1")
    public(res, 200, "GET /users/1")
    if res.status_code == 200:
        t.equal(ctx.body(res), asha, "The values are right, the time as ISO text")
    public(c.get("/users"), 200, "GET /users", lambda b: b[0] if isinstance(b, list) and b else b)
    public(c.post("/users", json={"email": "ravi@example.test", "name": "Ravi", "password": "x"}), 201, "POST /users")
    t.status(c.get("/users/99"), 404, "An unknown user is still a 404")

    docs = m.app.openapi()
    schema = docs["paths"]["/users/{user_id}"]["get"]["responses"]["200"]["content"]["application/json"]["schema"]
    name = schema.get("$ref", "").rsplit("/", 1)[-1]
    fields = docs.get("components", {}).get("schemas", {}).get(name, {}).get("properties", {})
    t.equal(sorted(fields), PUBLIC, "The OpenAPI document shows the same four fields",
            "The document doesn't know the shape of the answer. Name a response model on the route.")
