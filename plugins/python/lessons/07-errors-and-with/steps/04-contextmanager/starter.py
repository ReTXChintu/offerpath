from contextlib import contextmanager


@contextmanager
def temp_settings(settings, **changes):
    old = dict(settings)
    settings.update(changes)
    yield settings
    settings.update(old)
