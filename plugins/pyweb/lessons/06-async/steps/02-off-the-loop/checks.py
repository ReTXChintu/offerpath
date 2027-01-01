STACK = "fastapi"
LIMIT = 12


def check(ctx, t):
    m = ctx.app()
    if not m:
        return
    import vendors

    def go(path, want, label):
        vendors.CALLS.clear()
        out, took, gap = ctx.together(m.app, [path.format(n) for n in (1, 2, 3, 4)])
        t.equal([(r.status_code, ctx.body(r)) for r in out], [(200, want(n)) for n in (1, 2, 3, 4)],
                f"{label}: four requests at once get the right answers")
        ctx.show_text(f"{label}: 4 requests at once took {took * 1000:.0f} ms")
        return list(vendors.CALLS)

    def free(calls, label):
        stuck = [c for c in calls if c.get("blocks_loop")]
        t.ok(calls and not stuck, f"{label} leaves the event loop free",
             f"{len(stuck)} blocking calls ran on the event loop: nobody else was served in the meantime.")

    calls = go("/score/{}", lambda n: {"score": 60 + n}, "/score")
    free(calls, "/score")

    calls = go("/salary/{}", lambda n: {"salary": 1000 * n}, "/salary")
    loops = {c["loop"] for c in calls}
    t.ok(len(loops) == 1, "/salary uses the server's own event loop",
         f"The calls ran on {len(loops)} different loops. A new one per request can't share connections.")

    calls = go("/report/{}", lambda n: {"score": 60 + n, "salary": 1000 * n}, "/report")
    free(calls, "/report")
    vendors.CALLS.clear()
    ctx.together(m.app, ["/report/1"])
    spans = {c["what"]: (c["start"], c.get("end", 0)) for c in vendors.CALLS}
    both = len(spans) == 2 and max(s[0] for s in spans.values()) < min(s[1] for s in spans.values())
    t.ok(both, "/report waits for both clients at the same time",
         "The second call started only after the first had finished.")
