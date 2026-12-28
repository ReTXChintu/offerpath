---
id: secure-images
title: Small, safe images
order: 4
minutes: 20
interviewWeight: 3
topics: [docker, dockerfile, security, non-root, secrets, healthcheck, arg, env]
---

## concept
A production image should give an attacker as little as possible:

- **a small, pinned base** (`node:22-alpine` or a `slim` tag, never `latest`): fewer packages, fewer CVEs, repeatable builds;
- **no root**: if someone breaks into the app, they are a normal user, not root inside the container;
- **no secrets in any layer**: everything in an image, and in its build history, can be read by anyone who can pull it;
- **a healthcheck**, so Docker and orchestrators know when the app is really ready, not just started.

Scanners like `docker scout cves` or Trivy list known vulnerabilities in an image; run one in CI.

## step non-root
title: Run as a non-root user
kind: code
lang: dockerfile
check: script
minutes: 6

### concept
By default a container runs as **root**. The official Node images already have a user called **`node`** (uid 1000), so you only need to switch:

```dockerfile
USER node
```

Three things to know:

- `USER` changes the user for the next `RUN` lines **and** for the running container. Install packages first (they need root), then switch.
- `COPY` **ignores** `USER`: copied files belong to root unless you write `COPY --chown=node:node …`.
- A folder the app **writes** to (uploads, a cache) must belong to `node`. Make it while you are still root: `mkdir` and `chown` in a `RUN` before `USER node`. After `USER node`, a `mkdir` inside `/app` fails, because `/app` belongs to root.

### interview
Containers run as root by default, so I switch to an unprivileged user; the Node images ship one called node. I install dependencies as root, copy the app with --chown=node:node, create any folder the app writes to and give it to node, and then set USER node before CMD, so a compromised app has no root rights in the container.

### task
The API saves uploaded receipts in **`/app/uploads`**. Change the Dockerfile so that:

1. the app's files are copied with owner **`node:node`**;
2. `/app/uploads` exists and belongs to `node`, made while still root;
3. the container runs as **`node`**, set before `CMD`.

### hints
1. COPY has a flag that sets the owner of the copied files. The folder needs a RUN that makes it and changes its owner, and it must run before you switch user.
2. Put the user switch after that RUN and before CMD, with the name of the user that the Node image already has.

## step build-secret
title: Secrets at build time
kind: code
lang: dockerfile
check: script
minutes: 6

### concept
Your build needs a token to install packages from a private npm registry. The obvious ways all **leak** it:

| Way | Where the token ends up |
|---|---|
| `ARG NPM_TOKEN` + `--build-arg` | the image's build history and metadata (`docker history`) |
| `ENV NPM_TOKEN=…` | every container's environment, forever |
| `COPY .npmrc .` then `rm .npmrc` | the `COPY` layer still has the file |

BuildKit's **secret mount** gives a `RUN` the secret as a file that exists **only during that command** and is never saved in a layer:

```dockerfile
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc npm ci --omit=dev
```

and the build passes it in: `docker build --secret id=npmrc,src=$HOME/.npmrc .` (in GitHub Actions, the `secrets` input of `docker/build-push-action`). `npm` reads `/root/.npmrc` because the `RUN` runs as root.

A line `# syntax=docker/dockerfile:1` at the top picks the latest stable Dockerfile syntax; it is a good habit for mounts.

### interview
I never pass secrets with ARG, ENV or COPY, because they stay in the image's history or layers even if I delete the file later. For build-time secrets like a private registry token I use a BuildKit secret mount, RUN --mount=type=secret, which exposes the secret as a file only for that one command, and the CI passes it with --secret. Runtime secrets come from the orchestrator, never the image.

### task
The starter writes the token into `.npmrc` from a build argument. Change it so that:

1. there is **no** `ARG` (or `ENV`) with the token, and no `.npmrc` is written or copied;
2. `npm ci --omit=dev` runs with a **secret mount** with id **`npmrc`**, mounted at **`/root/.npmrc`**.

### hints
1. The token must reach only the install command. RUN has a mount flag for that, and a secret mount type.
2. Delete the build argument and the echo. Give the install RUN a mount flag with the type, the id npmrc and the target path of root's npmrc file, separated by commas.

## step healthcheck
title: A HEALTHCHECK that works on Alpine
kind: code
lang: dockerfile
check: script
minutes: 5

### concept
`HEALTHCHECK` tells Docker how to test that the app works, not just that the process is alive:

```dockerfile
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
```

- `--interval`: how often; `--timeout`: how long one check may take; `--start-period`: a grace time while the app starts; `--retries`: failures in a row before the container is **unhealthy**.
- Exit code **0** means healthy and **1** means unhealthy (`|| exit 1` turns any failure into 1).
- `docker ps` shows the state, and Compose's `depends_on: condition: service_healthy` waits for it.

The trap: **`node:22-alpine` has no `curl`**. It has BusyBox `wget`. You can also write a tiny Node script and run it with `node`. Use `127.0.0.1` rather than `localhost`, which can resolve to the IPv6 address first.

Kubernetes ignores `HEALTHCHECK`: it uses its own probes (lesson 10).

### interview
I add a HEALTHCHECK that calls the app's health endpoint, with an interval, a timeout, a start period and retries, so Docker reports the container as unhealthy when the app hangs even though the process is still running, and Compose can wait for it with service_healthy. On Alpine I use BusyBox wget or a small Node script, since curl isn't installed.

### task
The starter's healthcheck calls `curl`, which this image does not have. Rewrite it so that it:

1. calls `http://127.0.0.1:3000/health` with a tool the image has (`wget`, or `node` with a script);
2. sets `--interval`, `--timeout`, `--start-period` and `--retries`;
3. reports failure with exit code 1 (`|| exit 1` for a shell command).

### hints
1. Alpine images ship BusyBox, which has a small web client. The four options go between HEALTHCHECK and CMD.
2. Use wget in quiet mode with the output going to standard output, on the 127.0.0.1 address and the health path, and end the command with an or-exit-one.

## step arg-scope
title: ARG before FROM
kind: predict
minutes: 3
answer: 1

### concept
- **`ARG`** exists only **at build time**. `docker build --build-arg NAME=value` sets it. It is not in the running container.
- **`ENV`** is set at build time **and** in every container started from the image.
- An `ARG` **before** the first `FROM` can be used in `FROM` lines only. Inside a stage it is empty unless you declare it again with `ARG NAME` (no value needed: it keeps the default).

### interview
ARG is a build-time variable set with --build-arg and gone at runtime, while ENV persists into every container. An ARG declared before FROM is only in scope for the FROM lines; to use it inside a stage I declare it again with ARG and the same name. And neither one is a place for secrets.

### task
```dockerfile
ARG NODE_VERSION=22
FROM node:${NODE_VERSION}-alpine
RUN echo "Building with Node ${NODE_VERSION}"
```

What does the `RUN` print?

### choices
1. `Building with Node 22`
2. `Building with Node ` (the variable is empty)
3. The build fails: `NODE_VERSION` is not defined
4. `Building with Node ${NODE_VERSION}`, as written

### why
The `ARG` before `FROM` is outside every stage, so the `FROM` line can use it (the image really is `node:22-alpine`), but inside the stage it is not defined and the shell prints an empty value. Add `ARG NODE_VERSION` after `FROM` to bring it into the stage.
