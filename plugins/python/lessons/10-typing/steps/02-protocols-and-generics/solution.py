from typing import Protocol, runtime_checkable


@runtime_checkable
class Closeable(Protocol):
    def close(self) -> None: ...


def close_all(resources: list[Closeable]) -> int:
    closed = 0
    for r in resources:
        if isinstance(r, Closeable):
            r.close()
            closed += 1
    return closed


def first[T](items: list[T]) -> T | None:
    return items[0] if items else None


class Stack[T]:
    def __init__(self) -> None:
        self._items: list[T] = []

    def push(self, item: T) -> None:
        self._items.append(item)

    def pop(self) -> T:
        return self._items.pop()

    def __len__(self) -> int:
        return len(self._items)
