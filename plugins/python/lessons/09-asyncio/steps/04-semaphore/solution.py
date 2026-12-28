import asyncio


async def fetch_limited(ids, fetch, limit):
    sem = asyncio.Semaphore(limit)

    async def one(job_id):
        async with sem:
            return await fetch(job_id)

    return list(await asyncio.gather(*(one(i) for i in ids)))
