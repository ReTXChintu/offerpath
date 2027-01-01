---
id: flask-and-choosing
title: Flask, deployment and choosing
order: 15
minutes: 23
interviewWeight: 2
topics: [flask, gunicorn, uvicorn, deployment, fastapi vs django]
---

## step flask-app
title: Flask in one exercise
kind: code
lang: python
check: lib
minutes: 10

### concept
**Flask** is Python's Express: routing, request and response, and everything else is your choice. It is WSGI, so synchronous. Many companies have one in production.

```python
from flask import Blueprint, Flask, abort, current_app, jsonify, request

books = Blueprint("books", __name__, url_prefix="/books")      # an Express Router

@books.get("/<int:book_id>")
def show(book_id):
    book = current_app.config["BOOKS"].get(book_id)
    if book is None:
        abort(404)                                             # raises, like FastAPI's HTTPException
    return book                                                # a dict becomes JSON

@books.post("")
def add():
    data = request.get_json()                                  # nothing is validated for you
    return {"id": 1}, 201                                      # the body and the status

def create_app(config=None):                                   # an "app factory"
    app = Flask(__name__)
    app.config.from_mapping(config or {})
    app.register_blueprint(books)
    return app
```

The surprise for a Node developer is `request`. You import it as a global, and yet it is a different one in every request. It is a **proxy** to a context variable: the same idea as `AsyncLocalStorage`. Outside a request it raises "Working outside of request context". `current_app` and `g` (a scratch object for one request) work the same way.

Errors are HTML pages by default. An API registers error handlers that return JSON.

### interview
Flask is a small WSGI framework, close to Express: routes, blueprints as routers, and you add the rest. Its request object looks global, but it's a context-local proxy, so each request sees its own. I build the app in a factory function, so that tests get a fresh one with their own configuration. I'd keep an existing Flask service, and start a new API in FastAPI because of validation and typing.

### task
Write a small Flask API with an app factory:

- `create_app(jobs)` returns a new app that serves the given dict of jobs. Two apps don't share anything;
- `GET /jobs/<id>`: the job, or a **404**;
- `POST /jobs`: needs a JSON object with a `title` that is a text and not blank. Then **201** with the new job (`id` is one above the highest). Otherwise a **400**;
- **every** error is JSON, `{"error": "…"}`: also an unknown path, and a body that isn't JSON at all.

### hints
1. Keep the dict in the app's config, and read it in the routes through the current app.
2. Every error raised with abort, and Flask's own ones, share one base class from werkzeug. One error handler for that class covers them all.
3. Reading the JSON of a broken body raises one of those errors too, so it's covered. But a list or a text is valid JSON, so check what you got.

## step connection-math
title: Too many connections
kind: predict
lang: bash
answer: 3
minutes: 5

### concept
An ASGI or WSGI process uses one CPU core at most, so a server runs several **workers**. They are separate processes: nothing in memory is shared, neither caches, nor counters, nor the **connection pool**.

```bash
# in each of 3 containers
uvicorn app.main:app --workers 4
```

```python
engine = create_engine(DATABASE_URL)       # the defaults: pool_size=5, max_overflow=10
```

### task
How many connections can this service open to PostgreSQL at its peak?

### choices
1. 5
2. 15
3. 60
4. 180

### why
Each process has its own pool: up to 5 permanent connections and 10 more under load, so 15. Four workers in three containers make 12 processes: 12 × 15 = **180**. PostgreSQL's default limit is 100, so at peak the service gets "too many clients already", and during a rolling release the old and the new containers even count together.

What to do: size the pool from the database's side (say 80 connections / 12 processes: `pool_size=4, max_overflow=2`), or put **PgBouncer** in between.

Around the command: Uvicorn can start workers itself. **Gunicorn** is a process manager in front of a WSGI app, and it can run Uvicorn workers for an ASGI app. In Kubernetes, people often run **one** process per container, and let the cluster restart and scale them. Behind a proxy, the server needs to be told to trust `X-Forwarded-*` headers, or every client has the proxy's address.

### interview
Each worker is its own process with its own connection pool, so the real number of connections is containers times workers times pool size plus overflow. I calculate that against the database's limit, count both versions during a rolling release, and add PgBouncer when it gets tight. The same goes for in-memory caches and rate limits: they are per process, so shared state belongs in Redis.

## step choose
title: FastAPI, Django or Flask?
kind: explain
minutes: 7
prompt: "A team of four starts a new product in Python: a back office with logins, roles and reports for internal staff, a public JSON API for a mobile app, and later a feature that streams AI answers. Which framework would you choose, and why?"
keyPoints: [Django brings the ORM and migrations and admin and authentication and forms in one tested package, the back office with roles and reports fits the Django admin and saves weeks, FastAPI brings validation from type hints and OpenAPI docs and async out of the box, streaming and many slow outside calls fit FastAPI and ASGI, Django can serve the JSON API with Django REST Framework or Django Ninja, one possible answer is Django for the product and a small FastAPI service for the AI streaming part, splitting into two services costs operation and shared authentication so it can wait until it is needed, the team's own experience matters as much as the features]

### concept
| | Django | FastAPI | Flask |
|---|---|---|---|
| You get | ORM, migrations, admin, login, forms, security | validation, typed dependencies, OpenAPI, async | routing |
| You choose yourself | the API layer (DRF or Ninja) | ORM (SQLAlchemy), migrations (Alembic), login, layout | nearly everything |
| Model of work | WSGI first. Async views exist, and the ORM has async methods, but transactions don't work in async code | ASGI first | WSGI |
| Feels like | Rails, Laravel | Nest without the container, plus Zod | Express |
| Good at | products with many screens and a relational model | APIs, services in front of models and other APIs | small services, existing code |
| Weak spot | many slow outside calls in one request | you build the product parts yourself | every project looks different |

Three honest remarks:

- **Speed** rarely decides. The database does most of the waiting. FastAPI's advantage is many requests that wait at the same time.
- **Both** is a normal answer: Django for the product, a small FastAPI service for the AI part. It costs a second deployment and a way to share the login.
- What the **team** knows often weighs more than a feature table. Say that too.

### interview
I'd look at what the product mostly is. Logins, roles, reports and staff screens are what Django gives for free, and its REST framework covers the mobile API, so I'd start there. Streaming AI answers is long-lived waiting, which fits FastAPI, so I'd add a small FastAPI service for that when the feature comes, and share the login through signed tokens. If it were only an API in front of models and other services, I'd take FastAPI alone. And if the team already knew one of them well, that would count a lot.
