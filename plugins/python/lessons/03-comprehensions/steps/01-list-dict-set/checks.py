USERS = [
    {"id": 7, "email": "asha@acme.io", "active": True, "plan": "pro"},
    {"id": 3, "email": "ravi@mail.com", "active": False, "plan": "free"},
    {"id": 9, "email": "ken@acme.io", "active": True, "plan": "team"},
]


def check(ctx, t):
    m = ctx.load("active_emails", "by_id", "domains", "plan_labels")
    if not m:
        return
    t.equal(m.active_emails(USERS), ["asha@acme.io", "ken@acme.io"], "active_emails: only active users")
    t.ok(ctx.uses("ListComp", inside="active_emails"), "active_emails uses a list comprehension",
         "Write it as one list comprehension with an if filter, instead of a loop with append.")
    t.equal(m.by_id(USERS), {7: USERS[0], 3: USERS[1], 9: USERS[2]}, "by_id: a dict of id to user")
    t.ok(ctx.uses("DictComp", inside="by_id"), "by_id uses a dict comprehension")
    t.equal(m.domains(USERS), {"acme.io", "mail.com"}, "domains: a set of unique domains")
    t.ok(ctx.uses("SetComp", inside="domains"), "domains uses a set comprehension")
    t.equal(m.plan_labels(USERS), ["PRO", "free", "free"], "plan_labels: one label per user",
            "Every user needs a label. A filter at the end drops users; a conditional before the for picks a value.")
