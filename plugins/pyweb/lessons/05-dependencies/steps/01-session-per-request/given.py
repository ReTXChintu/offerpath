# ==== file: db.py ====
"""A tiny stand-in for a database session that writes down what happens to it."""

EVENTS = []
ROWS = []
BROKEN = False  # a commit that fails, for example on a constraint


class Session:
    def __init__(self):
        self.new = []
        EVENTS.append("open")

    def add(self, row: dict):
        self.new.append(row)

    def commit(self):
        if BROKEN:
            EVENTS.append("commit failed")
            raise RuntimeError("could not commit: disk full")
        ROWS.extend(self.new)
        self.new = []
        EVENTS.append("commit")

    def rollback(self):
        self.new = []
        EVENTS.append("rollback")

    def close(self):
        EVENTS.append("close")
