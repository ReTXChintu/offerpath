import functools


def retry(fn, times):
    def wrapper(*args, **kwargs):
        for attempt in range(times):
            try:
                return fn(*args, **kwargs)
            except Exception:
                pass

    return wrapper
