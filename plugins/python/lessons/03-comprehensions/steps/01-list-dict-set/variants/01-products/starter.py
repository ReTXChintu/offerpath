def in_stock_names(products):
    names = []
    for p in products:
        names.append(p["name"])
    return names


def price_by_sku(products):
    return [p["price"] for p in products]


def categories(products):
    return [p["category"] for p in products]


def stock_labels(products):
    return ["sold out" for p in products if p["stock"] == 0]
