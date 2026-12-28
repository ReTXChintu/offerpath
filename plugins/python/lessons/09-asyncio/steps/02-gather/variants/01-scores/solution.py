import asyncio


async def scores(names, fetch_score):
    values = await asyncio.gather(*(fetch_score(n) for n in names))
    return dict(zip(names, values))


async def total_known(names, fetch_score):
    values = await asyncio.gather(*(fetch_score(n) for n in names), return_exceptions=True)
    return sum(v for v in values if not isinstance(v, Exception))
