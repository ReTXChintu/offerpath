"""The SQL a block of code sent (web.py and djangolab.py)."""


class Sent:
    """SQL statements seen while a block ran."""

    def __init__(self):
        self.all = []

    def count(self, word=""):
        return sum(1 for s in self.all if s.upper().startswith(word.upper()))

    @property
    def selects(self):
        return self.count("SELECT")
