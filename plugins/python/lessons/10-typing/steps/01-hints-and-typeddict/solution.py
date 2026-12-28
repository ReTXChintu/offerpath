from typing import NotRequired, TypedDict


class JobDict(TypedDict):
    title: str
    salary: int
    remote: NotRequired[bool]


def find_job(jobs: list[JobDict], title: str) -> JobDict | None:
    for job in jobs:
        if job["title"].lower() == title.lower():
            return job
    return None


def average_salary(jobs: list[JobDict]) -> float | None:
    if not jobs:
        return None
    return sum(job["salary"] for job in jobs) / len(jobs)


def remote_titles(jobs: list[JobDict]) -> list[str]:
    return [job["title"] for job in jobs if job.get("remote", False)]
