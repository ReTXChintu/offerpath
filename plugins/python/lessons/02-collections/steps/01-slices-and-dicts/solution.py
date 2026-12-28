def page(items, number, size):
    start = (number - 1) * size
    return items[start:start + size]


def newest_first(items):
    return items[::-1]


def count_words(text):
    counts = {}
    for word in text.lower().split():
        counts[word] = counts.get(word, 0) + 1
    return counts
