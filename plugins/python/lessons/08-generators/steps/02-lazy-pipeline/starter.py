from itertools import islice


def parse(lines):
    records = []
    for line in lines:
        date, level, message = line.split(" ", 2)
        records.append((level, message))
    return records


def only(level, records):
    return [r for r in records if r[0] == level]


def first(n, level, lines):
    return [message for _, message in only(level, parse(lines))][:n]
