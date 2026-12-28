from contextlib import contextmanager

_MISSING = object()


@contextmanager
def temp_settings(settings, **changes):
    old = {key: settings.get(key, _MISSING) for key in changes}
    settings.update(changes)
    try:
        yield settings
    finally:
        for key, value in old.items():
            if value is _MISSING:
                settings.pop(key, None)
            else:
                settings[key] = value
