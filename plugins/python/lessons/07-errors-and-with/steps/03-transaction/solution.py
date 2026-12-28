class Transaction:
    def __init__(self, db):
        self.db = db
        self.committed = False

    def set(self, key, value):
        self.db[key] = value

    def __enter__(self):
        self._before = dict(self.db)
        self.committed = False
        return self

    def __exit__(self, exc_type, exc, tb):
        if exc_type is None:
            self.committed = True
        else:
            self.db.clear()
            self.db.update(self._before)
            self.committed = False
        return False
