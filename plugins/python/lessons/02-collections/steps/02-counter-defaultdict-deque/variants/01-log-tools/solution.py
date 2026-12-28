from collections import Counter, defaultdict, deque


def level_counts(logs):
    return Counter(log["level"] for log in logs).most_common()


def messages_by_service(logs):
    groups = defaultdict(list)
    for log in logs:
        groups[log["service"]].append(log["message"])
    return dict(groups)


class LastErrors:
    def __init__(self, limit):
        self._errors = deque(maxlen=limit)

    def add(self, log):
        if log["level"] == "ERROR":
            self._errors.append(log["message"])

    def messages(self):
        return list(self._errors)
