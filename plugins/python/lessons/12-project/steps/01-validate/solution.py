from dataclasses import dataclass, field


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
