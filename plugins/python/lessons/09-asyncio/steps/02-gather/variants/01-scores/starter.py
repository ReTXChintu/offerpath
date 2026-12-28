import asyncio


async def scores(names, fetch_score):
    result = {}
    for name in names:
        result[name] = await fetch_score(name)
    return result


async def total_known(names, fetch_score):
    values = await asyncio.gather(*(fetch_score(n) for n in names))
    return sum(values)
