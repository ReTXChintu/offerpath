def page(items, number, size):
    return items[number:number + size]


def newest_first(items):
    items.reverse()
    return items


def count_words(text):
    counts = {}
    for word in text.split():
        counts[word] += 1
    return counts
