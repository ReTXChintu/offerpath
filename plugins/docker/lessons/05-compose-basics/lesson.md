---
id: compose-basics
title: "Docker Compose: an API and Postgres"
order: 5
minutes: 16
interviewWeight: 3
topics: [docker, docker compose, compose, postgres, volumes, networks, depends_on, healthcheck]
---

## concept
**Docker Compose** runs several containers as one app, described in one file, `compose.yaml` (the older name `docker-compose.yml` still works):

```yaml
services:
  api:            # a service: one or more containers from one image
    build: .
  db:
    image: postgres:17-alpine
```

- `docker compose up -d` builds what is needed, creates a **network** for the project, and starts every service; `docker compose down` stops and removes them (add `-v` to delete the volumes too).
- On that network every service is reachable by its **name**: the API connects to the host **`db`**.
- The top-level `version:` key is obsolete; Compose ignores it.

In this plugin the checks read your Compose file against the official **Compose Specification** schema, then check the points of each step.

## step api-and-db
title: An API and its database
kind: code
lang: yaml
check: script
minutes: 6

### concept
The keys you use most in a service:

| Key | Does |
|---|---|
| `build: .` | build the image from the Dockerfile in this folder |
| `image: postgres:17-alpine` | use a ready image (pin the tag) |
| `ports: ["3000:3000"]` | publish **host:container**. Quote it: YAML 1.1 readers turn some unquoted pairs like `22:22` into a number |
| `environment:` | variables for the container |
| `volumes: ["pgdata:/var/lib/postgresql/data"]` | keep data in a **named volume** |

Without a volume, the database lives in the container's writable layer and is **gone** when the container is removed. A **named volume** (declared under the top-level `volumes:` key) is managed by Docker and survives `docker compose down`. A **bind mount** (`./src:/app/src`) maps a host folder, which is good for live reload in development, not for database files.

For `postgres:17` the data folder is `/var/lib/postgresql/data`. (From `postgres:18` the image keeps data under `/var/lib/postgresql`, so you mount that folder instead.)

### interview
In Compose I define the API and Postgres as services on the project's default network, so the API reaches the database by its service name, db, not localhost. The database keeps its data in a named volume, declared at the top level, so it survives docker compose down, and I publish only the ports I need from the host, quoted, as host:container.

### task
Fix `compose.yaml`:

1. `api` publishes port **3000** on the host, written as a **quoted** `"3000:3000"`;
2. `api` connects to the database by its **service name**, not `localhost`;
3. `db` uses a **pinned** Postgres 17 image (`postgres:17-alpine`);
4. `db` keeps its data in a **named volume** `pgdata` mounted at `/var/lib/postgresql/data`, declared under the top-level `volumes:`.

### hints
1. Inside the api container, localhost is the api container itself. Every service is reachable on the project network by the name you gave it.
2. Quote the port pair. Add a volumes list to db that maps the volume name to the data folder with a colon, and add a top-level volumes key with that name under it.

## step localhost-trap
title: Why localhost fails in a container
kind: predict
minutes: 3
answer: 2

### concept
Each container has its **own network namespace**: its own `localhost`, its own ports. Ports you publish with `ports:` are for the **host** to reach the container; containers talk to each other over the Compose network, by service name, on the **container** port.

### interview
Each container has its own network stack, so localhost inside the API container is the API container itself. Containers on the same Compose network reach each other by service name on the container port, so the connection string uses db:5432; published ports are only for reaching a container from the host.

### task
```yaml
services:
  api:
    build: .
    environment:
      DATABASE_URL: postgres://app:app@localhost:5432/app
  db:
    image: postgres:17-alpine
    ports: ["5432:5432"]
    environment:
      POSTGRES_PASSWORD: app
```

`docker compose up`. The API starts and tries to connect. What happens?

### choices
1. It connects: port 5432 is published
2. It connects, but only after Postgres is ready
3. `ECONNREFUSED`: nothing listens on 5432 inside the api container
4. It connects to the Postgres on your laptop instead

### why
`localhost` inside `api` is the `api` container. Postgres listens in the `db` container, so the connection is refused. `ports: ["5432:5432"]` only lets the **host** reach Postgres (for a GUI client, say). Use `db:5432`, and you can even drop the published port.

## step healthy-start
title: Wait until the database is healthy
kind: code
lang: yaml
check: script
minutes: 6

### concept
`depends_on: [db]` only waits until the `db` **container has started**, not until Postgres accepts connections. The API starts too early and crashes on its first query.

The fix has two parts:

1. give `db` a **healthcheck**: `pg_isready` answers once Postgres accepts connections:

```yaml
healthcheck:
  test: ["CMD-SHELL", "pg_isready -U app -d app"]
  interval: 5s
  timeout: 3s
  retries: 5
  start_period: 10s
```

2. make `api` wait for it: `depends_on: { db: { condition: service_healthy } }`.

And a **restart policy** for the API: `restart: unless-stopped` restarts it after a crash or a reboot of the Docker daemon, unless you stopped it yourself.

A trap: Compose replaces `$VAR` and `${VAR}` in the file with values from **your** shell and `.env` when it reads the file. To let the container's shell expand a variable, write `$$POSTGRES_USER`.

### interview
depends_on alone only waits for the container to start, not for the database to accept connections. I give Postgres a healthcheck with pg_isready and make the API depend on it with condition service_healthy, and I set restart unless-stopped so a crash or a daemon restart brings the API back. The app still retries its database connection, because a database can go away later too.

### task
Starting from the last step's file:

1. give `db` a healthcheck that runs **`pg_isready`** (with `-U app`), with `interval`, `timeout` and `retries`;
2. make `api` start only when `db` is **healthy**;
3. give `api` the restart policy **`unless-stopped`**.

### hints
1. The short list form of depends_on cannot say "healthy". Use the long form: a map from the service name to its condition.
2. The healthcheck test is a list that starts with CMD-SHELL and then the pg_isready command with the user flag. The condition value is service_healthy, and the restart key goes on the api service.
