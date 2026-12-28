JOBS = [
    {"title": "Backend", "skills": ["python", "sql", "docker"]},
    {"title": "Full stack", "skills": ["react", "python", "sql"]},
    {"title": "Data", "skills": ["python", "pandas"]},
    {"title": "Frontend", "skills": ["react", "css"]},
]


def check(ctx, t):
    m = ctx.load("top_skills", "by_city", "Recent")
    if not m:
        return
    t.equal(m.top_skills(JOBS, 2), [("python", 3), ("sql", 2)], "The top 2 skills, with counts, most common first")
    t.equal(m.top_skills(JOBS, 3), [("python", 3), ("sql", 2), ("react", 2)], "Ties keep the order they were first seen")
    people = [("Asha", "Pune"), ("Ravi", "Delhi"), ("Meera", "Pune"), ("Ken", "Pune")]
    groups = m.by_city(people)
    t.equal(groups, {"Pune": ["Asha", "Meera", "Ken"], "Delhi": ["Ravi"]}, "Names grouped by city, in order",
            "Each city should list every name in it. Are you replacing the list instead of adding to it?"
            if isinstance(groups, dict) and groups.get("Pune") == ["Ken"] else None)
    t.ok(type(groups) is dict, "by_city returns a plain dict",
         f"It returned a {type(groups).__name__}. Wrap it in dict() so a missing city doesn't quietly add a key.")
    r = m.Recent(3)
    for x in "abcde":
        r.add(x)
    t.equal(r.items(), ["c", "d", "e"], "Recent(3) keeps the last 3 items, oldest first")
    t.equal(m.Recent(2).items(), [], "A new Recent is empty")
