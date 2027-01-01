from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Path, Query

app = FastAPI()

COMPANIES = [
    {"slug": "acme", "name": "Acme", "size": 40, "remote": True},
    {"slug": "zebra-labs", "name": "Zebra Labs", "size": 900, "remote": False},
    {"slug": "beta", "name": "Beta", "size": 120, "remote": True},
]


@app.get("/companies")
def list_companies(
    sort: Literal["name", "size"] = "name",
    remote: bool | None = None,
    min_size: Annotated[int, Query(ge=0)] = 0,
):
    found = [
        c for c in COMPANIES
        if c["size"] >= min_size and (remote is None or c["remote"] == remote)
    ]
    return sorted(found, key=lambda c: c[sort], reverse=sort == "size")


@app.get("/companies/{slug}")
def get_company(slug: Annotated[str, Path(pattern=r"^[a-z0-9-]+$")]):
    company = next((c for c in COMPANIES if c["slug"] == slug), None)
    if company is None:
        raise HTTPException(status_code=404, detail="Company not found")
    return company
