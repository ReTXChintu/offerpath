def check(ctx, t):
    m = ctx.load("temp_settings")
    if not m:
        return
    s = {"debug": False, "region": "in"}
    with m.temp_settings(s, debug=True, timeout=5) as got:
        t.ok(got is s, "It yields the settings dict")
        t.equal(dict(s), {"debug": True, "region": "in", "timeout": 5}, "Inside: the changes are applied")
        s["region"] = "eu"
    t.equal(s, {"debug": False, "region": "eu"}, "After: debug is back and timeout is gone; region is untouched",
            f"After the block the dict is {s!r}. Put changed keys back, remove new ones, and leave the rest alone.")
    s = {"debug": False}
    try:
        with m.temp_settings(s, debug=True):
            raise ValueError("boom")
    except ValueError:
        pass
    t.equal(s, {"debug": False}, "After an error in the block, the settings are restored too",
            "The error is raised at the yield. Wrap the yield in try/finally.")
