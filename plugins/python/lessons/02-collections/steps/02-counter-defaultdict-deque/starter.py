from collections import Counter, defaultdict, deque


def top_skills(jobs, n):
    counts = {}
    for job in jobs:
        for skill in job["skills"]:
            counts[skill] = counts.get(skill, 0) + 1
    return list(counts.items())[:n]


def by_city(people):
    groups = {}
    for name, city in people:
        groups[city] = [name]
    return groups


class Recent:
    def __init__(self, limit):
        self.limit = limit
        self.seen = []

    def add(self, item):
        self.seen.append(item)

    def items(self):
        return self.seen
