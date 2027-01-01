from fastapi import FastAPI, Request

app = FastAPI()

COMPANIES = [
    {"slug": "acme", "name": "Acme", "size": 40, "remote": True},
    {"slug": "zebra-labs", "name": "Zebra Labs", "size": 900, "remote": False},
    {"slug": "beta", "name": "Beta", "size": 120, "remote": True},
]


@app.get("/companies")
def list_companies(request: Request):
    query = request.query_params
    found = [c for c in COMPANIES if c["size"] >= int(query.get("min_size", 0))]
    if query.get("remote"):
        found = [c for c in found if c["remote"] == bool(query["remote"])]
    return sorted(found, key=lambda c: c[query.get("sort", "name")])


@app.get("/companies/{slug}")
def get_company(slug: str):
    return next((c for c in COMPANIES if c["slug"] == slug), None)
