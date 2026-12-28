from collections import Counter, defaultdict, deque


def level_counts(logs):
    counts = {}
    for log in logs:
        counts[log["level"]] = 1
    return list(counts.items())


def messages_by_service(logs):
    return {log["service"]: log["message"] for log in logs}


class LastErrors:
    def __init__(self, limit):
        self.logs = []

    def add(self, log):
        self.logs.append(log)

    def messages(self):
        return [log["message"] for log in self.logs]
