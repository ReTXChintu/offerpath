def check(ctx, t):
    m = ctx.load("split_bill", "money")
    if not m:
        return
    t.equal(m.split_bill(1000, 3), [334, 333, 333], "split_bill(1000, 3) is [334, 333, 333]",
            None if isinstance(m.split_bill(1000, 3)[0], int) else
            "The shares must be whole cents (ints). Did you use / instead of //?")
    t.equal(m.split_bill(900, 3), [300, 300, 300], "An even split: [300, 300, 300]")
    parts = m.split_bill(1001, 4)
    t.equal(sum(parts), 1001, "The parts add up to the total (1001 over 4 people)",
            f"The parts add up to {sum(parts)}, not 1001. Give the left-over cents to the first people.")
    t.equal(parts, [251, 250, 250, 250], "The extra cent goes to the first person")
    t.equal(m.split_bill(5, 1), [5], "One person pays it all")
    t.raises(ValueError, m.split_bill, 100, 0, label="0 people raises ValueError")
    t.equal(m.money(33400), "$334.00", 'money(33400) is "$334.00"')
    t.equal(m.money(5), "$0.05", 'money(5) is "$0.05"')
    t.equal(m.money(123456), "$1234.56", 'money(123456) is "$1234.56"')
