import dataclasses


def check(ctx, t):
    m = ctx.load("Job", "Salary", "raise_salary")
    if not m:
        return
    t.ok(dataclasses.is_dataclass(m.Job), "Job is a dataclass", "Put @dataclass above class Job and list its fields.")
    if not dataclasses.is_dataclass(m.Job):
        return
    job = m.Job("Backend", "Acme")
    t.equal((job.title, job.company, job.tags, job.remote), ("Backend", "Acme", [], False),
            'Job("Backend", "Acme") has no tags and remote False')
    other = m.Job("QA", "Beta")
    job.tags.append("python")
    t.equal(other.tags, [], "Each job gets its own tags list", "Use field(default_factory=list) for tags.")
    t.equal(repr(m.Job("A", "B", ["x"], True)), "Job(title='A', company='B', tags=['x'], remote=True)",
            "The generated repr lists the fields in order")
    t.ok(m.Job("A", "B") == m.Job("A", "B"), "Two jobs with the same fields are ==")
    s = m.Salary(1000)
    t.equal((s.amount, s.currency), (1000, "INR"), "Salary(1000) is 1000 INR")
    params = getattr(m.Salary, "__dataclass_params__", None)
    t.ok(params is not None and params.frozen, "Salary is frozen", "Use @dataclass(frozen=True).")
    t.raises(dataclasses.FrozenInstanceError, setattr, s, "amount", 5, label="Changing a Salary raises FrozenInstanceError")
    t.raises(ValueError, m.Salary, -1, label="A negative amount raises ValueError")
    t.equal(hash(m.Salary(5)) == hash(m.Salary(5)), True, "Equal salaries have the same hash (set and dict keys work)")
    raised = m.raise_salary(m.Salary(1000, "EUR"), 15)
    t.equal(raised, m.Salary(1150, "EUR"), "raise_salary(Salary(1000, 'EUR'), 15) is Salary(1150, 'EUR')")
    t.equal(type(raised.amount), int, "The new amount is an int", "Use floor division so the amount stays an int.")
    t.equal(m.raise_salary(m.Salary(999), 10).amount, 1098, "Rounded down: 999 + 10% is 1098")
    t.equal(s, m.Salary(1000), "The old salary is unchanged")
