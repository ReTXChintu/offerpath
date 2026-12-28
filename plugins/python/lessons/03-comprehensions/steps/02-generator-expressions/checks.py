ORDERS = [
    {"id": 1, "amount": 250, "paid": True, "days_late": 0},
    {"id": 2, "amount": 100, "paid": False, "days_late": 45},
    {"id": 3, "amount": 400, "paid": True, "days_late": 0},
    {"id": 4, "amount": 50, "paid": False, "days_late": 10},
]


class Watched(dict):
    """An order that remembers it was looked at."""
    seen = []

    def __getitem__(self, key):
        Watched.seen.append(dict.__getitem__(self, "id"))
        return dict.__getitem__(self, key)


def check(ctx, t):
    m = ctx.load("total_paid", "has_overdue", "all_positive")
    if not m:
        return
    t.equal(m.total_paid(ORDERS), 650, "total_paid adds only paid orders (650)")
    t.equal(m.total_paid([]), 0, "No orders: 0")
    t.ok(not ctx.uses("ListComp", inside="total_paid"), "total_paid builds no list",
         "Square brackets build a whole list first. Use a generator expression: round brackets, or none inside sum().")
    t.equal(m.has_overdue(ORDERS), True, "Order 2 is unpaid and 45 days late: True")
    paid_late = [{"id": 1, "amount": 5, "paid": True, "days_late": 90}]
    t.equal(m.has_overdue(paid_late), False, "A paid order is never overdue",
            "Only unpaid orders count as overdue. Add a condition on paid.")
    Watched.seen = []
    many = [Watched(id=i, amount=1, paid=False, days_late=40 if i == 1 else 0) for i in range(100)]
    m.has_overdue(many)
    t.ok(max(Watched.seen, default=0) <= 1, "has_overdue stops at the first overdue order",
         f"It looked at orders up to id {max(Watched.seen, default=0)}. Give any() a generator, not a list, so it can stop early.")
    t.equal(m.all_positive(ORDERS), True, "All amounts are above zero: True")
    t.equal(m.all_positive(ORDERS + [{"id": 5, "amount": 0, "paid": True, "days_late": 0}]), False,
            "An amount of 0 is not positive: False", "Zero is not greater than zero. Check the comparison.")
