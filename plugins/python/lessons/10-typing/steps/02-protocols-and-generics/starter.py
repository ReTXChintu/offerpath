from typing import Protocol, runtime_checkable


class Closeable(Protocol):
    def close(self) -> None: ...


def close_all(resources):
    for r in resources:
        r.close()
    return len(resources)


def first(items):
    return items[0]


class Stack:
    def __init__(self):
        self.items = []
