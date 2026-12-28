import asyncio
import time


async def fake_fetch(job_id):
    # Later ids finish first, so the order must come from gather, not from finishing.
    await asyncio.sleep(0.2 - job_id * 0.02)
    if job_id < 0:
        raise LookupError(f"job {job_id} not found")
    return {"id": job_id, "title": f"Job {job_id}"}


async def check(ctx, t):
    m = ctx.load("fetch_all", "fetch_settled")
    if not m:
        return
    start = time.perf_counter()
    jobs = await m.fetch_all([1, 2, 3, 4, 5], fake_fetch)
    took = time.perf_counter() - start
    t.equal([j["id"] for j in jobs], [1, 2, 3, 4, 5], "fetch_all returns the jobs in the order of the ids")
    t.ok(took < 0.6, f"All five at once: {took:.2f} s (one call is about 0.2 s)",
         f"It took {took:.2f} s: the calls ran one after another. Gather them instead of awaiting in a loop.")
    t.equal(await m.fetch_all([], fake_fetch), [], "No ids: an empty list")
    try:
        settled = await m.fetch_settled([1, -1, 2], fake_fetch)
    except LookupError:
        t.fail("fetch_settled never raises", "It raised LookupError. Pass return_exceptions=True to gather.")
        return
    t.equal(settled, [("ok", {"id": 1, "title": "Job 1"}), ("error", "job -1 not found"), ("ok", {"id": 2, "title": "Job 2"})],
            "fetch_settled gives ok or error tuples, in order")
