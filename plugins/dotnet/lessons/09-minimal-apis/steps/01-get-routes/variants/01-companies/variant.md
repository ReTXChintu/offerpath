The companies live in the `companies` list. Add:

1. `GET /companies` → 200 with all companies (a JSON array).
2. `GET /companies/{id}` (an int) → 200 with the company, or 404 if there is none. `/companies/acme` must be a 404 too.
