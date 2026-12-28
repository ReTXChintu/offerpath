def active_emails(users):
    result = []
    for u in users:
        result.append(u["email"])
    return result


def by_id(users):
    return [u for u in users]


def domains(users):
    return [u["email"].split("@")[1] for u in users]


def plan_labels(users):
    return ["PRO" for u in users if u["plan"] == "pro"]
