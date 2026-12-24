---
id: lists
title: Lists
order: 5
minutes: 12
interviewWeight: 3
topics: [rest, express, http]
---

## step pagination
title: Pagination (offset and cursor)
kind: code
lang: javascript
check: script
minutes: 6

### concept
Never return a whole table in one response. With 1 million rows the response is huge and slow. **Pagination** means sending the list in **pages**.

### 1. Offset / limit

The client says how many items (`limit`) and how many to skip (`offset`).

```
GET /items?limit=10&offset=20     -> items 21..30
```

In SQL: `SELECT * FROM items ORDER BY id LIMIT 10 OFFSET 20`.

A good response tells the client where it is and how to get the next page:

```json
{
  "data": [ ... 10 items ... ],
  "total": 25,
  "limit": 10,
  "offset": 20,
  "next": null
}
```

`next` is the URL of the next page, or `null` on the last page. (Some APIs also send `prev`, or a `Link` header.)

**Good:** simple, you can jump to page 7, you can show "page 3 of 10".
**Bad:**
- **Slow on big tables:** `OFFSET 1000000` still makes the database read and throw away 1 million rows.
- **Page drift:** if a new row is inserted while the user pages, items move. The user sees one item twice or misses one.

### 2. Cursor (keyset)

The client sends a **cursor**: a marker for "the last item I saw". The server returns items *after* it.

```
GET /feed?limit=10                    -> items 1..10,  nextCursor: "MTA"
GET /feed?limit=10&cursor=MTA         -> items 11..20, nextCursor: "MjA"
```

In SQL: `SELECT * FROM posts WHERE id > 10 ORDER BY id LIMIT 10`. With an index on `id`, this is **fast on any page**.

The cursor is often **opaque**: an encoded string (for example base64 of the last id), so clients do not build it themselves and you can change its content later.

```js
const encode = (id) => Buffer.from(String(id)).toString('base64url');
const decode = (cursor) => Number(Buffer.from(cursor, 'base64url').toString());
```

**Good:** fast, stable when rows are added (no drift). Best for infinite scroll and feeds.
**Bad:** no "jump to page 7", no simple "page X of Y".

### Rules for both

- A **default** limit (e.g. 10) when the client sends none.
- A **max** limit (e.g. 50), so nobody can ask for 1 million rows.
- **400** for bad values: `limit=abc`, `limit=0`, `offset=-5`.
- Always use a **stable sort order** (e.g. by `id`), or pages are random.

### interview
For pagination I use offset/limit when the data is small or users need page numbers, and cursor (keyset) pagination for big or fast-changing data like feeds. Offset gets slow on deep pages because the database still scans the skipped rows, and it drifts when rows are inserted; a cursor uses `WHERE id > lastId` on an index, so it's fast and stable. Either way I set a default and a maximum limit, validate the values with a 400, use a stable sort, and return metadata like `total` or `nextCursor` and a `next` link.

### task
There are 25 items (`id` 1..25) and 25 posts.

**A. `GET /items` (offset)**
1. Query `limit` (default **10**, max **50**: a bigger value is reduced to 50) and `offset` (default **0**).
2. Return `{ data, total, limit, offset, next }`. `next` is `"/items?limit=L&offset=O"` for the next page, or `null` when there are no more items.
3. `limit` that is not a whole number from 1 up, or `offset` that is not a whole number from 0 up → **400** `{ "error": "..." }`.

**B. `GET /feed` (cursor)**
4. Query `limit` (default 10, max 50) and optional `cursor`.
5. Return `{ data, nextCursor }`: posts with `id` greater than the cursor's id, sorted by `id`. `nextCursor` is a string for the last post in `data`, or `null` when there are no more posts.
6. A cursor that cannot be decoded → **400**.

### hints
1. Parse with `const limit = req.query.limit === undefined ? 10 : Number(req.query.limit);` then check `Number.isInteger(limit) && limit >= 1`. Use `Math.min(limit, 50)`. Page: `items.slice(offset, offset + limit)`. `next` exists when `offset + limit < items.length`. For the feed: `const afterId = cursor ? decode(cursor) : 0;` then `posts.filter((p) => p.id > afterId).slice(0, limit)`; there are more if the filtered list is longer than `limit`.

## step filter-sort
title: Filtering and sorting safely
kind: code
lang: javascript
check: script
minutes: 6

### concept
Clients often want *some* items, in *some* order. In REST we use the **query string** for this, on the collection URL:

```
GET /employees?department=eng                 filter
GET /employees?minSalary=80000                filter with a range
GET /employees?sort=-salary,name              sort: salary high→low, then name A→Z
GET /employees?department=eng&sort=name&limit=10   combine with pagination
```

The sort format `sort=-salary,name` is common (JSON:API uses it): fields separated by commas, a leading **`-` means descending**.

### Whitelist the fields

Never pass the client's field name straight into a query:

```js
// DANGEROUS
db.query(`SELECT * FROM employees ORDER BY ${req.query.sort}`);  // SQL injection!
Employee.find(req.query);                                         // NoSQL injection: ?salary[$gt]=0
```

Instead, keep a **whitelist** (an allow-list) of fields the client may use:

```js
const SORTABLE = ['name', 'salary', 'hiredAt'];
if (!SORTABLE.includes(field)) {
  return res.status(400).json({ error: `Cannot sort by "${field}"` });
}
```

Why a whitelist:
- **Security:** blocks injection, and blocks sorting or filtering by secret fields (sorting by `passwordHash` leaks information through the order).
- **Performance:** you only allow fields that have a **database index**. Sorting a big table by a column without an index is very slow.
- **A clear contract:** the allowed fields are documented and stable.

Return **400** for an unknown field. Do not silently ignore it: the client thinks the filter worked and shows wrong data.

### Parse the values

Query values are always **strings**. `?minSalary=80000` gives `"80000"`. Convert and check: `Number("abc")` is `NaN` → 400.

### Sort by several keys

```js
list.sort((a, b) => {
  for (const { field, dir } of sortKeys) {
    if (a[field] < b[field]) return -1 * dir;
    if (a[field] > b[field]) return 1 * dir;
  }
  return 0; // equal on all keys
});
```

Tip: sort a **copy** (`[...list]`), not the original array.

### interview
Filtering, sorting and pagination go in the query string of the collection URL, like `GET /employees?department=eng&sort=-salary,name`. I always whitelist which fields can be filtered and sorted: it blocks SQL/NoSQL injection, stops people sorting by sensitive fields, and keeps queries on indexed columns. Unknown fields or bad values get a 400 instead of being silently ignored, and I convert query strings to the right types before using them.

### task
Build `GET /employees`:

1. Optional filter `department` (exact match).
2. Optional filter `minSalary`: only employees with `salary >= minSalary`. If it is not a number → **400**.
3. Optional `sort`: comma-separated fields, `-` prefix means descending, e.g. `sort=-salary,name`. Only `name`, `salary` and `hiredAt` are allowed. Any other field (like `passwordHash`) → **400** `{ "error": "Cannot sort by \"<field>\"" }`.
4. Return `{ "data": [...] }`. Never include `passwordHash` in the items.
5. Do not change the original `employees` array order (sort a copy).

### hints
1. Split the sort string: `req.query.sort.split(',').map((part) => part.startsWith('-') ? { field: part.slice(1), dir: -1 } : { field: part, dir: 1 })`. Check every field with `SORTABLE.includes(field)` before sorting. Remove the secret with `({ passwordHash, ...rest }) => rest` in a `.map`.
