def make_limiter(max_calls):
    calls = 0

    def allow():
        calls += 1
        return calls <= max_calls

    return allow


def rank_jobs(jobs):
    jobs.sort(key=lambda j: j["salary"])
    return jobs
