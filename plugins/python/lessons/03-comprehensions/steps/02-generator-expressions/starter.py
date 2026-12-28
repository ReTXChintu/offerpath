def total_paid(orders):
    return sum([o["amount"] for o in orders])


def has_overdue(orders):
    return any([o["days_late"] > 30 for o in orders])


def all_positive(orders):
    for o in orders:
        if o["amount"] < 0:
            return False
    return True
