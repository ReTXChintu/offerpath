def chunks(items, size):
    items = list(items)
    return [items[i:i + size] for i in range(0, len(items), size)]


def flatten(items):
    for item in items:
        if isinstance(item, list):
            flatten(item)
        else:
            yield item
