import asyncio


async def with_timeout(coro, seconds, default):
    try:
        return await asyncio.wait_for(coro, timeout=seconds)
    except TimeoutError:
        return default


async def fastest(fns):
    tasks = [asyncio.create_task(f()) for f in fns]
    done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    for task in pending:
        task.cancel()
    return done.pop().result()
