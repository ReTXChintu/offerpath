import typing


class File:
    def __init__(self):
        self.closed = False

    def close(self):
        self.closed = True


class Socket:
    def __init__(self):
        self.closed = False

    def close(self):
        self.closed = True


def check(ctx, t):
    m = ctx.load("Closeable", "close_all", "first", "Stack")
    if not m:
        return
    try:
        fits = isinstance(File(), m.Closeable)
    except TypeError:
        t.fail("isinstance works with Closeable", "isinstance refused the protocol. Add @runtime_checkable.")
        return
    t.ok(fits, "A class with close() is Closeable, without inheriting")
    t.ok(not isinstance("text", m.Closeable), "A str is not Closeable")
    things = [File(), "not a resource", Socket(), 42]
    count = None
    try:
        count = m.close_all(things)
    except AttributeError as err:
        t.fail("close_all skips what can't be closed", f"It raised AttributeError: {err}. Check each item with isinstance first.")
    if count is not None:
        t.equal(count, 2, "close_all closes 2 of the 4 items")
        t.ok(things[0].closed and things[2].closed, "Both resources are closed")
    params = getattr(m.first, "__type_params__", ())
    t.equal(len(params), 1, "first has one type parameter (first[T])", "Write the type parameter in brackets after the name: first[T].")
    if params:
        T = params[0]
        t.equal(typing.get_type_hints(m.first), {"items": list[T], "return": T | None}, "first(items: list[T]) -> T | None")
    t.equal(m.first(["a", "b"]), "a", 'first(["a", "b"]) is "a"')
    t.equal(m.first([]), None, "first([]) is None")
    t.equal(len(getattr(m.Stack, "__type_params__", ())), 1, "Stack is generic: Stack[T]")
    t.ok(hasattr(m.Stack, "__class_getitem__"), "Stack[int] works as a type")
    s = m.Stack()
    if not hasattr(s, "push"):
        t.fail("Stack has push and pop", "Add push(item), pop() and __len__ to Stack.")
        return
    s.push(1)
    s.push(2)
    t.equal(len(s), 2, "len(stack) is 2 after two pushes")
    t.equal([s.pop(), s.pop()], [2, 1], "pop returns the last pushed first")
    t.raises(IndexError, s.pop, label="pop on an empty stack raises IndexError")
