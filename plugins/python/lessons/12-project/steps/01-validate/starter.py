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
    if "title" not in data:
        raise ValidationError([{"field": "title", "message": "is required"}])
    return JobIn(data["title"], data["company"], data.get("salary"), data.get("tags", []))
