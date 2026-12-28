import asyncio


async def fetch_all(ids, fetch):
    return list(await asyncio.gather(*(fetch(i) for i in ids)))


async def fetch_settled(ids, fetch):
    results = await asyncio.gather(*(fetch(i) for i in ids), return_exceptions=True)
    return [("error", str(r)) if isinstance(r, Exception) else ("ok", r) for r in results]
