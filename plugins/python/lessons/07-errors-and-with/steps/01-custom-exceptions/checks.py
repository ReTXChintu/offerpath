def check(ctx, t):
    m = ctx.load("AppError", "NotFound", "InvalidField", "parse_age", "find_user")
    if not m:
        return
    t.ok(issubclass(m.AppError, Exception), "AppError is an Exception")
    t.ok(issubclass(m.NotFound, m.AppError), "NotFound is an AppError")
    t.ok(issubclass(m.InvalidField, m.AppError), "InvalidField is an AppError")
    err = m.InvalidField("email", "is required")
    t.equal((err.field, err.message, str(err)), ("email", "is required", "email: is required"),
            'InvalidField("email", "is required") keeps field and message; str is "email: is required"')
    t.equal(m.parse_age(" 34 "), 34, 'parse_age(" 34 ") is 34')
    bad = t.raises(m.InvalidField, m.parse_age, "thirty", label='parse_age("thirty") raises InvalidField')
    if bad is not None:
        t.equal(str(bad), "age: must be a whole number", 'Its text is "age: must be a whole number"')
        t.ok(isinstance(bad.__cause__, ValueError), "It is raised from the ValueError",
             "Use raise ... from err, so the original ValueError is kept as __cause__.")
    t.raises(m.InvalidField, m.parse_age, "151", label="151 is too old", match="between 0 and 150")
    t.raises(m.InvalidField, m.parse_age, "-1", label="-1 is too young", match="between 0 and 150")
    t.equal(m.parse_age("0"), 0, "0 is allowed")
    users = {1: "Asha", 2: "Ravi"}
    t.equal(m.find_user(users, 2), "Ravi", "find_user finds Ravi")
    nf = t.raises(m.NotFound, m.find_user, users, 42, label="A missing user raises NotFound, not KeyError")
    if nf is not None:
        t.equal(str(nf), "user 42 not found", 'Its text is "user 42 not found"')
