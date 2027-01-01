`GET /companies` was translated from Express and reads the query by hand. Use typed parameters:

- `sort` is `name` or `size` (default `name`); sizes go from large to small, names from A to Z;
- `remote` is a boolean and optional: without it, all companies are returned. `?remote=true` and `?remote=false` both filter;
- `min_size` is a whole number, 0 or more, default 0;
- anything else for these three is a **422**.

`GET /companies/{slug}` returns one company, or a **404** with the detail `Company not found`. A slug has only small letters, digits and hyphens: anything else is a **422**.
