def check(ctx, t):
    m = ctx.load("Money")
    if not m:
        return
    Money = m.Money
    a = Money(1250)
    t.equal((a.cents, a.currency), (1250, "USD"), "Money(1250) has 1250 cents, in USD")
    t.equal(repr(Money(1250, "EUR")), "Money(1250, 'EUR')", "repr is Money(1250, 'EUR')")
    t.equal(repr([Money(5)]), "[Money(5, 'USD')]", "A list of Money prints with your repr too")
    t.ok(Money(100) == Money(100), "Money(100) == Money(100)", "Two equal amounts should be ==. Define __eq__.")
    t.ok(Money(100) != Money(100, "EUR"), "A different currency is not equal")
    t.ok(Money(100) != 100, "Money(100) == 100 is False")
    eq = Money.__dict__.get("__eq__")
    t.ok(eq is not None and eq(Money(1), "x") is NotImplemented, "__eq__ returns NotImplemented for other types",
         "For a value that is not a Money, return NotImplemented (not False).")
    total = None
    try:
        total = Money(250) + Money(1000)
    except TypeError:
        pass
    t.ok(isinstance(total, Money) and total == Money(1250), "Money(250) + Money(1000) is Money(1250)",
         "Define __add__ and return a new Money.")
    t.raises(ValueError, lambda: Money(1, "USD") + Money(1, "EUR"), label="Adding USD and EUR raises ValueError")
    t.equal(Money(1250).dollars, 12.5, "Money(1250).dollars is 12.5 (a property, no brackets)",
            "dollars should be a property: put @property above the method.")
