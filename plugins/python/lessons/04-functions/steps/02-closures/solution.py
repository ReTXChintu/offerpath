def make_limiter(max_calls):
    calls = 0

    def allow():
        nonlocal calls
        calls += 1
        return calls <= max_calls

    return allow


def rank_jobs(jobs):
    return sorted(jobs, key=lambda j: (-j["salary"], j["title"]))
