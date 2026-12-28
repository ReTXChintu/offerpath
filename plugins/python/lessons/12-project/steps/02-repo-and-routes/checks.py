def check(ctx, t):
    m = ctx.load("JobRepo", "create_job", "get_job", "list_jobs", "delete_job", "HTTPException")
    if not m:
        return
    repo = m.JobRepo()
    a = m.create_job({"title": "Backend", "company": "Acme", "tags": ["python", "fastapi"]}, repo)
    t.equal(a, {"id": 1, "title": "Backend", "company": "Acme", "salary": None, "tags": ["python", "fastapi"]},
            "create_job returns the stored job with id 1")
    b = m.create_job({"title": "Frontend", "company": "Beta", "tags": ["react"]}, repo)
    c = m.create_job({"title": "Data", "company": "Gamma", "salary": 90, "tags": ["python"]}, repo)
    t.equal([b["id"], c["id"]], [2, 3], "Ids count up: 2, 3")
    t.equal(m.get_job(2, repo), b, "get_job(2) returns job 2")
    err = t.raises(m.HTTPException, m.get_job, 99, repo, label="A missing job raises HTTPException")
    if err is not None:
        t.equal((err.status_code, err.detail), (404, "Job 99 not found"), 'It is a 404 with "Job 99 not found"')
    t.equal(m.list_jobs(repo), {"items": [a, b, c], "count": 3}, "list_jobs gives items and count")
    t.equal(m.list_jobs(repo, tag="python"), {"items": [a, c], "count": 2}, 'list_jobs(tag="python") filters by tag')
    t.equal(m.delete_job(2, repo), None, "delete_job returns None")
    err = t.raises(m.HTTPException, m.delete_job, 2, repo, label="Deleting it again raises HTTPException")
    if err is not None:
        t.equal(err.status_code, 404, "It is a 404")
    d = m.create_job({"title": "QA", "company": "Delta"}, repo)
    t.equal(d["id"], 4, "A new job after a delete gets id 4 (ids are never reused)",
            "Keep a counter for the next id; the number of jobs goes down after a delete.")
    t.equal([j["id"] for j in m.list_jobs(repo)["items"]], [1, 3, 4], "The list is in id order")
    t.raises(m.ValidationError, m.create_job, {"title": "No company"}, repo, label="A bad body raises ValidationError")
