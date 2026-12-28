import asyncio
import time

SCORES = {"asha": 40, "ravi": 25, "ken": 10, "meera": 55, "li": 30}


async def fake_score(name):
    await asyncio.sleep(0.2)
    if name not in SCORES:
        raise KeyError(name)
    return SCORES[name]


async def check(ctx, t):
    m = ctx.load("scores", "total_known")
    if not m:
        return
    start = time.perf_counter()
    got = await m.scores(list(SCORES), fake_score)
    took = time.perf_counter() - start
    t.equal(got, SCORES, "scores gives every name with its score")
    t.ok(took < 0.6, f"All at once: {took:.2f} s", f"It took {took:.2f} s: the calls ran one after another. Use asyncio.gather.")
    try:
        total = await m.total_known(["asha", "nobody", "ken"], fake_score)
    except KeyError:
        t.fail("total_known never raises", "It raised KeyError. Pass return_exceptions=True to gather and skip the errors.")
        return
    t.equal(total, 50, "total_known skips the name that failed (40 + 10)")
