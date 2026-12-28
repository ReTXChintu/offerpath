import functools


def memoize(fn):
    @functools.wraps(fn)
    def wrapper(*args):
        cache = {}
        if args not in cache:
            cache[args] = fn(*args)
        return cache[args]

    return wrapper
