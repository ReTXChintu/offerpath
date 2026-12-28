def check(ctx, t):
    m = ctx.load("Transaction")
    if not m:
        return
    db = {"balance": 100}
    with m.Transaction(db) as tx:
        t.ok(isinstance(tx, m.Transaction), "as gives the Transaction itself", "Return self from __enter__.")
        tx.set("balance", 80)
        tx.set("last", "pay rent")
    t.equal(db, {"balance": 80, "last": "pay rent"}, "Without an error the changes stay")
    t.equal(tx.committed, True, "committed is True after a clean block")

    db = {"balance": 100}
    alias = db
    tx = m.Transaction(db)
    escaped = None
    try:
        with tx:
            tx.set("balance", 0)
            tx.set("oops", True)
            raise RuntimeError("payment failed")
    except RuntimeError as err:
        escaped = err
    t.ok(escaped is not None, "The error still reaches the caller",
         "__exit__ returned True, which swallows the error. Return False.")
    t.equal(db, {"balance": 100}, "After an error the dict is back as it was",
            f"The dict is {db!r}. Restore every key, and remove the ones added in the block.")
    t.ok(alias is db, "It is the same dict object (restored in place)")
    t.equal(tx.committed, False, "committed is False after an error")
