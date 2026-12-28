def active_emails(users):
    return [u["email"] for u in users if u["active"]]


def by_id(users):
    return {u["id"]: u for u in users}


def domains(users):
    return {u["email"].split("@")[1] for u in users}


def plan_labels(users):
    return ["PRO" if u["plan"] == "pro" else "free" for u in users]
