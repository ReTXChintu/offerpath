def in_stock_names(products):
    return [p["name"] for p in products if p["stock"] > 0]


def price_by_sku(products):
    return {p["sku"]: p["price"] for p in products}


def categories(products):
    return {p["category"] for p in products}


def stock_labels(products):
    return ["sold out" if p["stock"] == 0 else "available" for p in products]
