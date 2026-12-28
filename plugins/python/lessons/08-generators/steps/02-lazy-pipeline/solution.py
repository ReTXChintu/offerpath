from itertools import islice


def parse(lines):
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        _date, level, message = line.split(maxsplit=2)
        yield level, message


def only(level, records):
    return (r for r in records if r[0] == level)


def first(n, level, lines):
    return [message for _, message in islice(only(level, parse(lines)), n)]
