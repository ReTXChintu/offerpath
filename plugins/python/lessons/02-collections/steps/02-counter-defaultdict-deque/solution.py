from collections import Counter, defaultdict, deque


def top_skills(jobs, n):
    counts = Counter()
    for job in jobs:
        counts.update(job["skills"])
    return counts.most_common(n)


def by_city(people):
    groups = defaultdict(list)
    for name, city in people:
        groups[city].append(name)
    return dict(groups)


class Recent:
    def __init__(self, limit):
        self._items = deque(maxlen=limit)

    def add(self, item):
        self._items.append(item)

    def items(self):
        return list(self._items)
