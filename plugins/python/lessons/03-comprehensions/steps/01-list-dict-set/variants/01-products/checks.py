PRODUCTS = [
    {"sku": "P-1", "name": "Desk", "price": 450, "stock": 0, "category": "office"},
    {"sku": "P-2", "name": "Lamp", "price": 80, "stock": 12, "category": "home"},
    {"sku": "P-3", "name": "Chair", "price": 300, "stock": 3, "category": "office"},
]


def check(ctx, t):
    m = ctx.load("in_stock_names", "price_by_sku", "categories", "stock_labels")
    if not m:
        return
    t.equal(m.in_stock_names(PRODUCTS), ["Lamp", "Chair"], "in_stock_names: only products in stock")
    t.ok(ctx.uses("ListComp", inside="in_stock_names"), "in_stock_names uses a list comprehension",
         "Write it as one list comprehension with an if filter.")
    t.equal(m.price_by_sku(PRODUCTS), {"P-1": 450, "P-2": 80, "P-3": 300}, "price_by_sku: a dict of sku to price")
    t.ok(ctx.uses("DictComp", inside="price_by_sku"), "price_by_sku uses a dict comprehension")
    t.equal(m.categories(PRODUCTS), {"office", "home"}, "categories: a set of unique categories")
    t.ok(ctx.uses("SetComp", inside="categories"), "categories uses a set comprehension")
    t.equal(m.stock_labels(PRODUCTS), ["sold out", "available", "available"], "stock_labels: one label per product",
            "Every product needs a label. Put the conditional before the for, not as a filter at the end.")
