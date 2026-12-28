import asyncio


async def fetch_all(ids, fetch):
    results = []
    for job_id in ids:
        results.append(await fetch(job_id))
    return results


async def fetch_settled(ids, fetch):
    return await asyncio.gather(*(fetch(i) for i in ids))
