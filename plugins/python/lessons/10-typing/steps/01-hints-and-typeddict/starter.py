from typing import NotRequired, TypedDict


def find_job(jobs, title):
    for job in jobs:
        if job["title"] == title:
            return job


def average_salary(jobs):
    return sum(job["salary"] for job in jobs) / len(jobs)


def remote_titles(jobs):
    return [job["title"] for job in jobs if job["remote"]]
