---
id: project
title: "Mini project: ship a Node API"
order: 11
minutes: 30
interviewWeight: 2
project: true
topics: [docker, dockerfile, docker compose, github actions, ci/cd, deployment, project]
---

## concept
You containerise the **orders API** end to end, the way a team would before its first production deploy. It is a TypeScript Express app: `npm run build` compiles `src/` into `dist/`, `node dist/server.js` starts it on port 3000, `GET /health` answers "ok", and it stores orders in PostgreSQL (`DATABASE_URL`).

Three files, one per step:

1. a production **Dockerfile** and its **.dockerignore**;
2. a **compose.yaml** to run the API and Postgres on any laptop;
3. a **GitHub Actions** pipeline that tests, builds and pushes the image, and deploys it behind an approval.

Each step lists everything it needs, so you can do it without looking back. Say your choices out loud as you go, as you would in a live interview.

## step image
title: The image and its build context
kind: code
lang: dockerfile
check: script
minutes: 10

### concept
Everything from lessons 1 to 4 in one file. The editor holds **two files**: the Dockerfile at the top, and the `.dockerignore` after the line `# ==== file: .dockerignore ====`.

A quick review of what a reviewer looks for:

- a pinned, small base image, and a **multi-stage** build: compile in a build stage, ship only `dist/` and production dependencies;
- the package files copied and installed **before** the source, so the install is cached;
- **non-root** (`USER node`, files copied with `--chown=node:node`);
- a **HEALTHCHECK** that works on Alpine, `EXPOSE`, and `CMD` in **exec form**;
- a `.dockerignore` that keeps `node_modules`, `.git`, build output and every `.env` file out of the build.

### interview
The orders API's image is a two-stage build on node:22-alpine: the build stage installs everything with the package files copied first and compiles the TypeScript; the final stage sets NODE_ENV production, installs only production dependencies, copies dist owned by the node user, runs as node, has a wget healthcheck and starts node in exec form. The .dockerignore keeps node_modules, git data, build output and env files out of the build context.

### task
**Dockerfile**:

1. a stage **`build`** from `node:22-alpine`: copy `package.json` and `package-lock.json`, `npm ci`, copy the rest, `npm run build`;
2. a final stage from `node:22-alpine`: `NODE_ENV=production`, the package files and `npm ci --omit=dev`, then **`/app/dist`** from `build` (owned by `node`);
3. it runs as **`node`**, documents port **3000**, has a **HEALTHCHECK** on `http://127.0.0.1:3000/health` (with interval and timeout, no curl), and starts **`node dist/server.js`** in exec form.

**.dockerignore**: leave out `node_modules`, `.git`, `dist`, `coverage` and every `.env` file except `.env.example`.

### hints
1. Work through the list one line at a time: lessons 2, 3 and 4 each have a step for one part. The second file goes below the marker line, which must stay as it is.
2. Name the first stage with AS, copy the dist folder with both the from and the chown flags, switch the user before CMD, and use BusyBox wget with an or-exit-one in the healthcheck. In the ignore file, use a star for the env files and an exclamation mark for the example.

## step compose
title: Compose for the API and Postgres
kind: code
lang: yaml
check: script
minutes: 8

### concept
Lessons 5 and 6 in one file: services that reach each other by name, a named volume, a healthcheck that the API waits for, and no secrets in the file.

### interview
Locally the API and Postgres run with Compose: the API reaches the database by its service name and waits until pg_isready reports it healthy, Postgres keeps its data in a named volume, the password comes from a git-ignored .env file with a required-variable check, and the API restarts unless I stop it.

### task
Write `compose.yaml` with two services:

**`api`**: built from `.`; publishes `"3000:3000"` (quoted); `DATABASE_URL` is `postgres://orders:${POSTGRES_PASSWORD}@db:5432/orders`; starts when **`db` is healthy**; restart policy **`unless-stopped`**.

**`db`**: `postgres:17-alpine`; `POSTGRES_USER` and `POSTGRES_DB` are `orders`; `POSTGRES_PASSWORD` comes from the variable `POSTGRES_PASSWORD` and Compose **stops** if it is not set; its data is in the named volume **`pgdata`** at `/var/lib/postgresql/data`; a healthcheck with **`pg_isready`**, interval, timeout and retries.

Declare `pgdata` under the top-level `volumes:`.

### hints
1. Lesson 5 has the volume, the healthcheck and depends_on; lesson 6 has the variable forms. The api reaches the database by the service's name, never localhost.
2. Use the colon-question-mark form for the database password and the plain form inside the URL. The depends_on entry for db has the condition about being healthy.

## step pipeline
title: Test, build, deploy behind a gate
kind: code
lang: yaml
check: script
minutes: 12

### concept
Lessons 7 to 9 in one workflow, with one new idea: **service containers**. A job can start a database next to its runner for integration tests:

```yaml
services:
  postgres:
    image: postgres:17
    env: { POSTGRES_PASSWORD: test }
    ports: ["5432:5432"]
    options: >-
      --health-cmd pg_isready --health-interval 5s --health-timeout 5s --health-retries 10
```

The job's steps reach it on `localhost:5432`, and GitHub waits until its health check passes before the first step.

The image is tagged with **`github.sha`**, and the deploy uses that same tag: you deploy exactly what you tested, and a rollback is "deploy the previous SHA".

### interview
The pipeline runs tests on every pull request against a real Postgres service container. On main, it builds the image once with Buildx, tags it with the commit SHA and pushes it to GHCR with the built-in token, and the deploy job then deploys that exact tag in the production environment, which needs a reviewer's approval and never runs two deploys at once. To roll back, I deploy the previous SHA.

### task
Write `.github/workflows/cicd.yml`:

1. **triggers and safety**: pushes to `main` and every pull request; top-level `permissions: contents: read`; a workflow-level `concurrency` group from `github.workflow` and `github.ref` that cancels runs in progress;
2. **`test`**: a **`postgres`** service container (`postgres:17`, `POSTGRES_PASSWORD`, port `"5432:5432"`, a `--health-cmd pg_isready` option); steps: checkout, setup-node 22 with the npm cache, `npm ci`, `npm test` with a `DATABASE_URL` env on **`localhost:5432`**;
3. **`image`**: needs `test`; permissions `contents: read` and `packages: write`; Buildx, login to `ghcr.io` with `GITHUB_TOKEN`, and `docker/build-push-action` that pushes **only on a push to main** (not on pull requests) with a tag containing **`github.sha`**;
4. **`deploy`**: needs `image`; only for a push to `main`; environment **`production`**; concurrency group **`production`** without cancelling; runs `./scripts/deploy.sh` with **`DEPLOY_KEY`** from secrets and **`IMAGE`** (the image with the `github.sha` tag) as environment variables.

Pin every action to a version.

### hints
1. Build it job by job: the test job is lesson 7 plus a services block; the image job is the last step of lesson 8; the deploy job is the first step of lesson 9. Run a schema check often by pressing Check.
2. The test step's env has the URL with localhost, port 5432 and the service's password. The image tag and the IMAGE variable both end with a colon and the sha expression. The push input and the deploy condition both check the event name and the main ref.
