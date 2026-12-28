import asyncio
import time


async def check(ctx, t):
    m = ctx.load("with_timeout", "fastest")
    if not m:
        return
    state = {"finished": False, "cancelled": False}

    async def slow():
        try:
            await asyncio.sleep(1.5)
            state["finished"] = True
            return "slow result"
        except asyncio.CancelledError:
            state["cancelled"] = True
            raise

    async def quick():
        await asyncio.sleep(0.05)
        return "quick result"

    start = time.perf_counter()
    got = await m.with_timeout(slow(), 0.2, "default")
    took = time.perf_counter() - start
    t.equal(got, "default", "A slow call past the timeout gives the default")
    t.ok(took < 0.6, f"It gave up after about 0.2 s ({took:.2f} s)", f"It took {took:.2f} s. Use asyncio.wait_for with the timeout.")
    t.ok(state["cancelled"], "The slow coroutine was cancelled")
    t.equal(await m.with_timeout(quick(), 1, "default"), "quick result", "A quick call gives its own result")

    seen = {"cancelled": 0}

    def make(delay, value):
        async def run():
            try:
                await asyncio.sleep(delay)
                return value
            except asyncio.CancelledError:
                seen["cancelled"] += 1
                raise
        return run

    start = time.perf_counter()
    winner = await m.fastest([make(0.6, "a"), make(0.05, "b"), make(0.4, "c")])
    took = time.perf_counter() - start
    t.equal(winner, "b", "fastest returns the first result (b)")
    t.ok(took < 0.3, f"It returned as soon as b finished ({took:.2f} s)",
         f"It took {took:.2f} s: it waited for every call. Use asyncio.wait with FIRST_COMPLETED.")
    await asyncio.sleep(0)
    t.equal(seen["cancelled"], 2, "The two slower calls were cancelled", "Cancel the pending tasks after the first one finishes.")
