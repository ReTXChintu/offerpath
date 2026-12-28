import asyncio


async def fetch_limited(ids, fetch, limit):
    return list(await asyncio.gather(*(fetch(i) for i in ids)))
