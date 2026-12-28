def sliding(items, size):
    items = list(items)
    return [tuple(items[i:i + size]) for i in range(len(items))]
