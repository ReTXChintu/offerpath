def total_paid(orders):
    return sum(o["amount"] for o in orders if o["paid"])


def has_overdue(orders):
    return any(o["days_late"] > 30 for o in orders if not o["paid"])


def all_positive(orders):
    return all(o["amount"] > 0 for o in orders)
