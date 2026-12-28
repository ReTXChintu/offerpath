class Transaction:
    def __init__(self, db):
        self.db = db
        self.committed = False

    def set(self, key, value):
        self.db[key] = value

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        self.committed = True
        return True
