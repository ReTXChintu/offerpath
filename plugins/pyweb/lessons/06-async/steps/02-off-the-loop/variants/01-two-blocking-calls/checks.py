STACK = "fastapi"
LIMIT = 12


def check(ctx, t):
    m = ctx.app()
    if not m:
        return
    import vendors

    out, _, _ = ctx.together(m.app, ["/trip/pune", "/trip/goa", "/trip/atlantis"])
    t.equal(ctx.body(out[0]), {"price": 400, "weather": "sunny"}, "/trip/pune has the price and the weather")
    t.equal(ctx.body(out[1]), {"price": 300, "weather": "sunny"}, "/trip/goa too, at the same moment")
    t.equal((out[2].status_code, ctx.body(out[2])), (200, {"price": 800, "weather": None}), "Without the weather, the price is still there",
            f"/trip/atlantis is a {out[2].status_code}: {getattr(out[2], 'lab_error', ctx.body(out[2]))}")
    stuck = [c for c in vendors.CALLS if c["blocks_loop"]]
    t.ok(vendors.CALLS and not stuck, "The event loop stays free", f"{len(stuck)} blocking calls ran on the event loop.")
    vendors.CALLS.clear()
    ctx.together(m.app, ["/trip/pune"])
    spans = {c["what"]: (c["start"], c["end"]) for c in vendors.CALLS}
    t.ok(len(spans) == 2 and max(s[0] for s in spans.values()) < min(s[1] for s in spans.values()),
         "The two calls wait at the same time", "The second call started only after the first had finished.")
