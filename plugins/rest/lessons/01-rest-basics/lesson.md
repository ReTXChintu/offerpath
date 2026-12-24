---
id: rest-basics
title: REST basics
order: 1
minutes: 24
interviewWeight: 3
topics: [rest, express, http]
---

## step what-is-rest
title: What REST is
kind: code
lang: javascript
check: script
minutes: 6

### concept
**REST** (REpresentational State Transfer) is a *style* for building web APIs. It is not a library and not a standard. It is a set of rules that make APIs easy to guess and easy to use.

### The main ideas

1. **Resources.** Everything is a *thing* with an address (URL). A book, a user, an order. The URL names the thing: `/books/42`.
2. **Nouns, not verbs, in the URL.** The HTTP method is the verb. So `GET /books` (not `GET /getBooks`), `POST /books` (not `POST /createBook`).
3. **Representations.** The server sends a *representation* of the resource, usually JSON. The same book could also be sent as XML or HTML.
4. **Stateless.** Every request carries everything the server needs (for example the auth token). The server does not remember "the previous request" between calls. This makes it easy to run many servers behind a load balancer.
5. **Uniform interface.** Same methods, same status codes, same patterns everywhere. If you know how `/books` works, you can guess how `/authors` works.
6. Also: **cacheable** responses, a **client–server** split, and a **layered system** (proxies, CDNs, gateways can sit in the middle).

### Tiny example

```js
import express from 'express';
const app = express();

const books = [{ id: 1, title: 'Clean Code' }];

app.get('/books', (req, res) => res.json(books));            // the collection
app.get('/books/:id', (req, res) => {                        // one item
  const book = books.find((b) => b.id === Number(req.params.id));
  if (!book) return res.status(404).json({ error: 'Book not found' });
  res.json(book);
});

export default app;
```

### Bad vs good

| Bad (RPC style)          | Good (REST style)   |
|--------------------------|---------------------|
| `GET /getAllBooks`       | `GET /books`        |
| `GET /getBook?id=3`      | `GET /books/3`      |
| `POST /deleteBook/3`     | `DELETE /books/3`   |
| `POST /books/3/update`   | `PATCH /books/3`    |

Use **plural nouns** for collections (`/books`, not `/book`) and lowercase words with hyphens (`/order-items`).

**How the playground works:** your code must create an Express app and end with `export default app`. You do not call `app.listen()`. The checks send requests to your app with *supertest*.

### interview
REST is an architectural style where everything is a resource with its own URL, and we use the standard HTTP methods as the verbs: GET to read, POST to create, PUT/PATCH to update, DELETE to remove. URLs are plural nouns like `/books/42`, never verbs like `/getBook`. Each request is stateless — it carries its own auth and data — so any server instance can handle it, which helps scaling. Responses use proper status codes and can be cached.

### task
The starter code uses RPC-style URLs with verbs. Make it RESTful:

1. `GET /books` returns the full list as JSON (status 200).
2. `GET /books/:id` returns one book as JSON (status 200).
3. `GET /books/:id` for a book that does not exist returns **404** with JSON `{ "error": "Book not found" }`.
4. Remove the old verb routes (`/getAllBooks`, `/getBook`). They should give 404.

Tip: `req.params.id` is always a **string**. Convert it with `Number(...)` before you compare with a number id.

### hints
1. Use `app.get('/books', ...)` and `app.get('/books/:id', ...)`. Inside the second route: `const book = books.find((b) => b.id === Number(req.params.id));`. If `book` is `undefined`, `return res.status(404).json({ error: 'Book not found' });`.

## step http-methods
title: HTTP methods, safe and idempotent
kind: code
lang: javascript
check: script
minutes: 6

### concept
The **HTTP method** is the *verb* of a request. The URL is the *noun* (the resource).

| Method    | Meaning                         | Safe? | Idempotent? | Has body? |
|-----------|---------------------------------|-------|-------------|-----------|
| `GET`     | Read a resource                 | Yes   | Yes         | No        |
| `HEAD`    | Like GET, but headers only      | Yes   | Yes         | No        |
| `OPTIONS` | Which methods are allowed here? | Yes   | Yes         | No        |
| `POST`    | Create a new item (or run an action) | No | **No**   | Yes       |
| `PUT`     | Replace the whole item          | No    | Yes         | Yes       |
| `PATCH`   | Change some fields of the item  | No    | Not always  | Yes       |
| `DELETE`  | Remove the item                 | No    | Yes         | Usually no |

### Two words you must know

- **Safe** = the request does **not change** anything on the server. It only reads. GET, HEAD and OPTIONS are safe. Browsers, crawlers and caches may call safe requests any time.
- **Idempotent** = sending the **same request 1 time or 10 times leaves the server in the same state**. GET, PUT and DELETE are idempotent. POST is not: two POSTs create two items.

Why does it matter? Networks fail. If a request times out, the client does not know if it worked. For an **idempotent** request, the client (or a proxy) can simply **retry**. For POST, a retry can create a duplicate (two orders, two payments). Later we fix that with *idempotency keys*.

### DELETE is idempotent, even if the status changes

```text
DELETE /todos/1   →  204 No Content   (todo 1 is now gone)
DELETE /todos/1   →  404 Not Found    (todo 1 is still gone)
```

The **status code is different**, but the **server state is the same**: todo 1 does not exist. Idempotent is about the *state*, not about the response.

### PATCH: why "not always"?

`PATCH /users/1 { "name": "Ann" }` is idempotent (same result every time). But `PATCH /counters/1 { "op": "increment" }` is not — each call adds 1. So the spec does not promise PATCH is idempotent.

### Tiny example

```js
app.use(express.json());           // read JSON bodies into req.body

app.get('/todos', (req, res) => res.json(todos));

app.post('/todos', (req, res) => {
  const todo = { id: nextId++, title: req.body.title, done: false };
  todos.push(todo);
  res.status(201).json(todo);      // 201 = Created
});

app.delete('/todos/:id', (req, res) => {
  const index = todos.findIndex((t) => t.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: 'Todo not found' });
  todos.splice(index, 1);
  res.status(204).end();           // 204 = No Content (empty body)
});
```

### interview
GET, HEAD and OPTIONS are safe: they only read and never change server state. Idempotent means repeating the same request gives the same server state, so GET, PUT and DELETE are idempotent and can be retried safely after a timeout. POST is neither safe nor idempotent — retrying it can create duplicates — which is why payment APIs use idempotency keys. DELETE stays idempotent even though the second call returns 404, because the state (item is gone) is the same.

### task
Build an in-memory `/todos` API. The starter has the data and `express.json()` already.

1. `GET /todos` returns the array of todos (200).
2. `GET /todos/:id` returns one todo (200), or **404** `{ "error": "Todo not found" }`.
3. `POST /todos` with body `{ "title": "..." }` creates a todo `{ id, title, done: false }` and returns it with status **201**. The new id is the next number (4 for the first new todo).
4. `DELETE /todos/:id` removes the todo and returns **204** with an empty body. Deleting the same todo again returns **404**.

### hints
1. Use `todos.find(...)` for GET one and `todos.findIndex(...)` + `todos.splice(index, 1)` for DELETE. For POST: `const todo = { id: nextId++, title: req.body.title, done: false }; todos.push(todo); res.status(201).json(todo);`. For DELETE success use `res.status(204).end()` (no JSON — 204 must have no body).

## step put-vs-patch
title: PUT vs PATCH
kind: code
lang: javascript
check: script
minutes: 6

### concept
Both PUT and PATCH **update** an existing item. The difference is **how much** you send.

### PUT = replace the whole thing

With PUT, the client sends the **full new version** of the resource. The server **replaces** the old one with it.

- A field you do **not** send is **removed** (or reset to its default).
- So the client must send **all required fields**. If one is missing → **400 Bad Request**.
- PUT is **idempotent**: sending the same full object twice gives the same result.

```text
Before:  { "id": 1, "name": "Ann", "email": "ann@x.com", "city": "Pune" }
PUT /users/1   { "name": "Ann", "email": "ann@new.com" }
After:   { "id": 1, "name": "Ann", "email": "ann@new.com" }      ← city is gone!
```

### PATCH = change only some fields

With PATCH, the client sends **only the fields it wants to change**. Every other field stays as it was.

```text
Before:  { "id": 1, "name": "Ann", "email": "ann@x.com", "city": "Pune" }
PATCH /users/1   { "city": "Delhi" }
After:   { "id": 1, "name": "Ann", "email": "ann@x.com", "city": "Delhi" }
```

### Tiny example

```js
// PUT: build a brand new object from the body (keep only the id)
app.put('/users/:id', (req, res) => {
  const { name, email, city } = req.body;
  if (!name || !email) return res.status(400).json({ error: 'name and email are required' });
  users[i] = { id: users[i].id, name, email, ...(city !== undefined && { city }) };
  res.json(users[i]);
});

// PATCH: merge the body into the old object
app.patch('/users/:id', (req, res) => {
  users[i] = { ...users[i], ...req.body, id: users[i].id };  // never let the client change the id
  res.json(users[i]);
});
```

**Good habits**
- Never let the body change the `id`. The id comes from the URL.
- Only accept **known fields** (a whitelist). Otherwise a client could send `"role": "admin"`. (This is called *mass assignment*.)
- In real life most "edit" forms use **PATCH**. PUT is good when the client really owns the whole document (for example, saving settings).
- Other PATCH formats exist: *JSON Merge Patch* (what we do here) and *JSON Patch* (a list of operations like `{ "op": "replace", "path": "/city", "value": "Delhi" }`).

### interview
PUT replaces the whole resource: the client sends the complete representation, and any field not sent is removed, so missing required fields are a 400. PATCH is a partial update: only the fields sent are changed and the rest stay the same. PUT is idempotent by definition; PATCH usually is but is not guaranteed, for example an "increment" patch. In both cases the id comes from the URL and I whitelist which fields the client may change, to avoid mass assignment.

### task
The users have fields `id`, `name`, `email` (both required) and `city` (optional).

1. `PUT /users/:id` **replaces** the user. If `name` or `email` is missing → **400** `{ "error": "name and email are required" }`. A field not sent (like `city`) must be **removed**. Return the new user (200).
2. `PATCH /users/:id` changes **only** the fields sent. Other fields stay. Return the updated user (200).
3. Both routes: the `id` must never change (ignore `id` in the body). Unknown fields like `role` must be ignored.
4. Both routes: unknown user → **404** `{ "error": "User not found" }`.

### hints
1. For PUT: `const { name, email, city } = req.body;` then check `if (!name || !email)`. Build a new object: `const user = { id: old.id, name, email }; if (city !== undefined) user.city = city;`.
   For PATCH: copy only allowed fields: `for (const key of ['name', 'email', 'city']) if (key in req.body) old[key] = req.body[key];`.

## step url-design
title: URL design
kind: code
lang: javascript
check: script
minutes: 6

### concept
A good URL tells you **what** the thing is. The method tells you **what to do** with it.

### Collections and items

| URL              | What it is                     |
|------------------|--------------------------------|
| `/books`         | the **collection** (all books) |
| `/books/42`      | one **item** (book 42)         |
| `/authors/7`     | one author                     |

Rules: **plural nouns**, **lowercase**, words joined with **hyphens** (`/order-items`), no file endings (`/books.json`), no trailing slash.

### Nested resources (child belongs to a parent)

When a thing only makes sense **inside** another thing, nest it:

```text
GET  /authors/7/books        → books written by author 7
POST /orders/15/items        → add an item to order 15
GET  /orders/15/items/3      → item 3 of order 15
```

Keep nesting **shallow** (1–2 levels). `/countries/1/cities/2/streets/3/houses/4` is too deep. If a child has its own unique id, give it a top-level URL too: `GET /items/3`.

If the parent does not exist, return **404** — even for the child list. `GET /authors/999/books` should not return `[]`; the author is missing.

### Query strings: filter, sort, paginate

The **path** names the resource. The **query string** (after `?`) changes *how you look at the list*:

```text
GET /books?genre=fantasy                 filter
GET /books?sort=-year                    sort (minus = descending)
GET /books?limit=20&offset=40            paginate
GET /books?genre=fantasy&sort=title      combine them
```

Do **not** put filters in the path: `/books/genre/fantasy` is harder to combine and to cache.

### Actions that are not CRUD

Some operations are not "create / read / update / delete", for example *cancel an order*. Two choices:

1. Model it as a **state change**: `PATCH /orders/15 { "status": "cancelled" }` (most RESTful).
2. A pragmatic **action sub-resource**: `POST /orders/15/cancel`. This is OK when the action has side effects (refund, emails). Use it rarely, and still use POST, not GET.

### Tiny example

```js
app.get('/authors/:authorId/books', (req, res) => {
  const authorId = Number(req.params.authorId);
  if (!authors.some((a) => a.id === authorId)) {
    return res.status(404).json({ error: 'Author not found' });
  }
  res.json(books.filter((b) => b.authorId === authorId));
});
```

### interview
I design URLs around resources: plural nouns for collections like `/books`, an id for one item like `/books/42`, and shallow nesting for child resources, like `/authors/7/books`. Filtering, sorting and pagination go in the query string, for example `/books?genre=fantasy&sort=-year&limit=20`, not in the path. For actions that are not CRUD, I prefer a state change with PATCH, and only use an action URL like `POST /orders/15/cancel` when it really is a command with side effects.

### task
1. `GET /authors/:authorId/books` returns only the books of that author (200, JSON array).
2. If the author does not exist → **404** `{ "error": "Author not found" }` (not an empty list).
3. `GET /books?genre=fantasy` returns only books of that genre. Without `genre`, return all books.
4. Remove the old verb-style route `GET /getBooksByAuthor` (it should give 404).

### hints
1. Read the path part with `req.params.authorId` (a string — use `Number(...)`). Read the filter with `req.query.genre` (it is `undefined` when not sent). Example: `const list = genre ? books.filter((b) => b.genre === genre) : books;`.
