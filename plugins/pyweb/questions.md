# FastAPI and Django interview questions

Short model answers. Say them in your own words, and only claim experience you have: these exercises are not production experience with Python.

## Servers and async

### 1. What is the difference between WSGI and ASGI?
WSGI is the older, synchronous contract: the server calls the app once per request, and that worker is busy until it returns. ASGI is asynchronous: the app is a coroutine that receives and sends events, so one process can keep many slow connections open, stream, and do WebSockets. Flask and classic Django run on WSGI, FastAPI on ASGI.

### 2. How does a Python server handle many requests, compared with Node?
Node has one process with an event loop that handles all connections. A WSGI app gets its concurrency from several worker processes and threads, and each handles one request at a time. An ASGI app works like Node, with an event loop per process, and you still start several processes to use all CPU cores.

### 3. When do you write async def and when def in FastAPI?
async def when everything slow inside is awaited, and plain def when I call a blocking library or I'm not sure. FastAPI runs def routes in a thread pool, and async def routes on the event loop itself, where one blocking call stops every other request of that process.

### 4. Scenario: all endpoints of a FastAPI service get slow at the same time, health check included, and the CPU is nearly idle. What do you suspect?
A blocking call on the event loop: a synchronous HTTP client, a database driver or a sleep inside an async def route. While it waits, nothing else is served. I'd look for it with asyncio's debug mode, which logs slow callbacks, or a stack dump of the stuck process. The fix is an async client, a plain def route, or moving that call into the thread pool.

### 5. Does the GIL matter for a web API?
Mostly not, because requests wait for the database and the network, and a waiting thread releases the lock. It matters for CPU-heavy work in Python code: threads don't make that faster, so it goes into other processes or a job queue. There is a free-threaded build of Python without the lock, but I'd check that every library supports it before I rely on it.

## FastAPI and Pydantic

### 6. Why do teams choose FastAPI?
Type hints do the work of three tools: validation, documentation and editor support. Input is checked before my code runs, errors are a consistent 422, and the OpenAPI document is always up to date. It's async, which fits services that mostly call other services, and dependencies make it easy to test.

### 7. How does dependency injection in FastAPI differ from NestJS?
Nest has a container: classes are registered in modules, and by default built once for the app. In FastAPI a dependency is a function that a parameter asks for, called once per request and cached for that request. With yield it also cleans up. In tests I replace it through the dependency_overrides dict, with the function itself as the key.

### 8. What is a dependency with yield, and when does its clean-up run?
The code before the yield sets something up, such as a database session, and the code after it cleans up, also when the route raised. By default that happens after the response was sent. So closing there is fine, but a commit there can fail after the client already got its success. For that I use the function scope, or commit in the route.

### 9. How do you implement PATCH?
A model with every field optional, and model_dump with exclude_unset, so I apply only what the client sent. That separates a missing field from an explicit null. Columns that can't be empty keep a type without None, so null is refused with a 422.

### 10. Scenario: an endpoint suddenly returns password hashes to the client. How did it happen, and how do you prevent it?
Somebody returned the database object, or added a column to a model that is used for output as well. I give each endpoint a response model that lists the public fields, separate from the database model. FastAPI filters everything else out. A test that compares the keys of the response catches it too.

### 11. How do you protect routes in FastAPI?
A dependency reads the bearer token, verifies it with a fixed algorithm and a required expiry, and loads the user. Routes ask for the current user. Role checks are a dependency factory that I attach to the whole router, so a new route can't be forgotten. Ownership is checked in the query itself, and somebody else's row is a 404.

### 12. BackgroundTasks or Celery?
BackgroundTasks run in the same process after the response, with no retries, and they're gone if the process stops. I use them for small things I can afford to lose. Work that must happen, takes long or needs retries goes to a queue with its own workers.

### 13. How do you stream an answer from a language model?
With server-sent events: an async generator yields each piece as an event, so the user sees text at once. The status is already sent when something fails halfway, so I send an error event, and a done event at the end. When the client disconnects, the generator is cancelled, and I make sure that the model call stops too.

## Databases

### 14. What does the SQLAlchemy session do?
It is a unit of work. It tracks the objects I load or add, keeps one object per row, and writes the changes on flush, which a commit does first. I use one session per request. After a failed flush it must be rolled back before it can be used again.

### 15. Scenario: a page that lists 50 orders sends 51 queries. What do you do in SQLAlchemy, and what in Django?
It's the N+1 problem: a lazy relation is read in a loop. In SQLAlchemy I add joinedload for a single relation and selectinload for a collection. In Django it's select_related and prefetch_related, with a Prefetch object when the related rows are filtered. Then I pin the number of queries in a test, so it can't come back.

### 16. When does a Django QuerySet hit the database?
When I use the rows: in a loop, with list, len or bool, or by index. Filtering and chaining only describe the query. The rows are then cached in that QuerySet object, and a further filter makes a new one that asks again. To ask only whether rows exist, I use exists.

### 17. Scenario: two users buy the last ticket at the same moment, and both get it. How do you fix that in Django?
The code reads the number, decides in Python and writes back. I put it into transaction.atomic and lock the row with select_for_update, so the second request waits and then sees zero. Or I decrement with a conditional update using an F expression, and check how many rows changed. A check constraint that keeps the number at zero or above is a good second line. And I test it on PostgreSQL, because SQLite ignores select_for_update.

### 18. Scenario: you have to rename a column of a large table without downtime. How?
In steps, because during the release the old and the new code run together. First add the new column and write to both, then copy the old values in batches, then switch the reads, and drop the old column in a later release. Django asks about a rename and generates one, Alembic sees an add and a drop. So I read every generated migration, and even a correct rename breaks the old version while it's still running.

## Django

### 19. What do you get from Django that FastAPI doesn't have?
The ORM with migrations, the admin, users with sessions and permissions, forms, and security defaults against CSRF, XSS and clickjacking, all made to work together. With FastAPI I choose and connect those parts myself.

### 20. Why are people careful with Django signals?
They don't fire for queryset updates, bulk creates or raw SQL, so a rule in a signal is skipped silently. They run in the same transaction and request as the save, and they're invisible at the place where it happens. I use them to hook into apps I don't own, and for my own models I write a service function.

### 21. How do you keep users away from each other's data in Django REST Framework?
I scope get_queryset to the current user, so the list, retrieve, update, delete and my own actions only find their rows, and everything else is a 404. An object permission alone doesn't filter lists, and isn't called if I fetch the row myself. The owner is set in perform_create, never read from the body.

### 22. Scenario: confirmation mails go out for orders that don't exist in the database. What happened?
The mail or the job was sent inside a transaction that was rolled back afterwards. I move it into transaction.on_commit, so it only runs when the data is really there. With Celery there is delay_on_commit for that. It also fixes the opposite problem: a fast worker that looks for a row which isn't committed yet.

## Operating and choosing

### 23. Scenario: after you scale from 2 to 10 containers, PostgreSQL refuses connections. Why, and what do you do?
Every worker process has its own connection pool, so the total is containers times workers times pool size plus overflow. I calculate that against the database's limit, including the overlap during a release, make the pools smaller, and put PgBouncer in between if it's still too much.

### 24. Scenario: a customer was charged twice by a Celery task. How can that happen, and how do you prevent it?
Queues deliver at least once. With late acknowledgement, a worker that dies after the charge leaves the job unconfirmed, and it runs again from the start. With Redis, a task that takes longer than the visibility timeout is delivered a second time as well. I make the task idempotent: check the state first, and send the payment provider an idempotency key made from the order.

### 25. FastAPI, Django or Flask for a new project?
Django when it's a product with users, roles, many screens and a relational model, because so much of it is ready. FastAPI for an API in front of other services or models, and for streaming. Flask I'd keep where it already runs. If a Django product needs an AI feature that streams, a small FastAPI service beside it is a reasonable answer, and the team's own experience counts as much as the feature list.
