import asyncio
import time


async def check(ctx, t):
    m = ctx.load("fetch_limited")
    if not m:
        return
    live = {"now": 0, "max": 0}

    async def fetch(job_id):
        live["now"] += 1
        live["max"] = max(live["max"], live["now"])
        try:
            await asyncio.sleep(0.1)
            return job_id * 10
        finally:
            live["now"] -= 1

    start = time.perf_counter()
    got = await m.fetch_limited([1, 2, 3, 4, 5, 6], fetch, 2)
    took = time.perf_counter() - start
    t.equal(got, [10, 20, 30, 40, 50, 60], "Results in the order of the ids")
    t.equal(live["max"], 2, "At most 2 calls at the same time",
            f"Up to {live['max']} calls ran at once. Wrap each call in async with on a Semaphore(limit).")
    t.ok(took < 0.5, f"Still concurrent: about 0.3 s ({took:.2f} s)",
         f"It took {took:.2f} s: the calls ran one by one. Gather them, and let the semaphore hold them back.")
    live["max"] = 0
    await m.fetch_limited(list(range(10)), fetch, 4)
    t.equal(live["max"], 4, "With a limit of 4, at most 4 at a time")
