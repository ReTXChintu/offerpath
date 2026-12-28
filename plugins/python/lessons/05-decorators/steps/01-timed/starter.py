import functools
import time


def timed(fn):
    def wrapper(*args, **kwargs):
        start = time.perf_counter()
        fn(*args, **kwargs)
        wrapper.last_ms = time.perf_counter() - start

    return wrapper
