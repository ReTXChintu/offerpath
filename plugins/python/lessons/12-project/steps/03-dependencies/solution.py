import inspect
import types
import typing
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


def _convert(name, hint, text):
    if typing.get_origin(hint) in (types.UnionType, typing.Union):
        hint = next(a for a in typing.get_args(hint) if a is not type(None))
    if hint in (int, float, str):
        try:
            return hint(text)
        except ValueError:
            raise HTTPException(422, f"{name} must be {hint.__name__}") from None
    return text


def resolve_args(fn, path_params, query, body):
    hints = typing.get_type_hints(fn)
    resolved = {}
    kwargs = {}
    for name, param in inspect.signature(fn).parameters.items():
        if isinstance(param.default, Depends):
            dep = param.default.dependency
            if dep not in resolved:
                resolved[dep] = dep()
            kwargs[name] = resolved[dep]
        elif name in path_params:
            kwargs[name] = _convert(name, hints.get(name), path_params[name])
        elif name == "body":
            kwargs[name] = body
        elif name in query:
            kwargs[name] = _convert(name, hints.get(name), query[name])
        elif param.default is not inspect.Parameter.empty:
            kwargs[name] = param.default
        else:
            raise HTTPException(422, f"{name} is required")
    return kwargs


class Depends:
    def __init__(self, dependency):
        self.dependency = dependency


class App:
    """Routes like FastAPI's: @app.get("/jobs/{job_id}"), then app.handle("GET", "/jobs/7")."""

    def __init__(self):
        self.routes = []

    def _route(self, method, path, status):
        def register(fn):
            self.routes.append((method, path.strip("/").split("/"), status, fn))
            return fn
        return register

    def get(self, path):
        return self._route("GET", path, 200)

    def post(self, path):
        return self._route("POST", path, 201)

    def delete(self, path):
        return self._route("DELETE", path, 204)

    def handle(self, method, url, body=None):
        """Returns (status, response body)."""
        path, _, qs = url.partition("?")
        query = dict(pair.split("=", 1) for pair in qs.split("&") if "=" in pair)
        parts = path.strip("/").split("/")
        for m, pattern, status, fn in self.routes:
            if m != method or len(pattern) != len(parts):
                continue
            params = {}
            for want, got in zip(pattern, parts):
                if want.startswith("{"):
                    params[want[1:-1]] = got
                elif want != got:
                    break
            else:
                try:
                    return status, fn(**resolve_args(fn, params, query, body))
                except HTTPException as err:
                    return err.status_code, {"detail": err.detail}
                except ValidationError as err:
                    return 422, {"detail": err.errors}
        return 404, {"detail": "Not Found"}


app = App()
_repo = JobRepo()


def get_repo():
    return _repo


@app.post("/jobs")
def create(body: dict, repo: JobRepo = Depends(get_repo)):
    return create_job(body, repo)


@app.get("/jobs")
def list_all(tag: str | None = None, limit: int = 20, repo: JobRepo = Depends(get_repo)):
    result = list_jobs(repo, tag)
    return {"items": result["items"][:limit], "count": result["count"]}


@app.get("/jobs/{job_id}")
def read(job_id: int, repo: JobRepo = Depends(get_repo)):
    return get_job(job_id, repo)


@app.delete("/jobs/{job_id}")
def remove(job_id: int, repo: JobRepo = Depends(get_repo)):
    return delete_job(job_id, repo)
