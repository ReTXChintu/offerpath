from dataclasses import asdict, dataclass, field


class ValidationError(Exception):
    def __init__(self, errors):
        self.errors = errors
        super().__init__(f"{len(errors)} validation error(s)")


@dataclass
class JobIn:
    title: str
    company: str
    salary: int | None = None
    tags: list[str] = field(default_factory=list)


ALLOWED = {"title", "company", "salary", "tags"}


def parse_job(data):
    errors = []

    def bad(name, message):
        errors.append({"field": name, "message": message})

    title = data.get("title")
    if not isinstance(title, str) or not title.strip():
        bad("title", "is required")
    elif len(title.strip()) > 100:
        bad("title", "must be at most 100 characters")
    company = data.get("company")
    if not isinstance(company, str) or not company.strip():
        bad("company", "is required")
    salary = data.get("salary")
    if salary is not None and (isinstance(salary, bool) or not isinstance(salary, int) or salary < 0):
        bad("salary", "must be a whole number of 0 or more")
    tags = data.get("tags", [])
    if not isinstance(tags, list) or not all(isinstance(t, str) for t in tags):
        bad("tags", "must be a list of strings")
    for key in sorted(set(data) - ALLOWED):
        bad(key, "is not allowed")
    if errors:
        raise ValidationError(errors)
    return JobIn(title.strip(), company.strip(), salary, list(tags))


class HTTPException(Exception):
    def __init__(self, status_code, detail):
        self.status_code = status_code
        self.detail = detail
        super().__init__(f"{status_code}: {detail}")


class JobRepo:
    def __init__(self):
        self._jobs = {}
        self._next_id = 1

    def add(self, job_in):
        job = {"id": self._next_id, **asdict(job_in)}
        self._jobs[job["id"]] = job
        self._next_id += 1
        return job

    def get(self, job_id):
        return self._jobs.get(job_id)

    def delete(self, job_id):
        return self._jobs.pop(job_id, None) is not None

    def list(self, tag=None):
        return [j for j in self._jobs.values() if tag is None or tag in j["tags"]]


def create_job(body, repo):
    return repo.add(parse_job(body))


def get_job(job_id, repo):
    job = repo.get(job_id)
    if job is None:
        raise HTTPException(404, f"Job {job_id} not found")
    return job


def list_jobs(repo, tag=None):
    items = repo.list(tag)
    return {"items": items, "count": len(items)}


def delete_job(job_id, repo):
    if not repo.delete(job_id):
        raise HTTPException(404, f"Job {job_id} not found")
    return None
