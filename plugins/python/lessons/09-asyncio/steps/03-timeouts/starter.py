import asyncio


async def with_timeout(coro, seconds, default):
    return await coro


async def fastest(fns):
    results = await asyncio.gather(*(f() for f in fns))
    return results[0]
