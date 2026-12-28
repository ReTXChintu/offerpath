---
id: dockerfile-basics
title: Images, containers and your first Dockerfile
order: 1
minutes: 15
interviewWeight: 3
topics: [docker, dockerfile, containers, images, cmd, entrypoint]
---

## concept
Three words you must keep apart:

| Word | What it is | Like… |
|---|---|---|
| **Image** | a read-only package: a base OS layer, your app, its dependencies, and how to start it | a class |
| **Container** | a running (or stopped) instance of an image, with its own writable layer, network and process tree | an object |
| **Registry** | a store of images, by name and tag (`node:22-alpine`, `ghcr.io/me/api:1.4.0`) | npm for images |

A **Dockerfile** is the recipe for an image. Each instruction (`FROM`, `COPY`, `RUN` …) adds a **layer**. `docker build -t api .` builds it; `docker run -p 3000:3000 api` starts a container.

A container is **not a VM**: it shares the host's kernel. It is a normal process with isolation (namespaces) and limits (cgroups). That is why it starts in milliseconds.

In these lessons the checks **read and lint** what you write, like a careful reviewer: no Docker is needed on your computer. To try a file for real, copy it into a project and run `docker build`.

## step first-dockerfile
title: A Dockerfile for a small API
kind: code
lang: dockerfile
check: script
minutes: 6

### concept
The basic instructions:

| Instruction | Does |
|---|---|
| `FROM node:22-alpine` | the base image. Always use a **fixed tag**: `FROM node` means `node:latest`, which changes under you |
| `WORKDIR /app` | the working folder for the next instructions (created if missing) |
| `COPY src dest` | copies files from the **build context** (your project folder) into the image |
| `RUN npm ci` | runs a command **at build time** and saves the result as a layer |
| `EXPOSE 3000` | documents the port the app listens on. It does **not** publish it: `docker run -p` does |
| `CMD ["node", "server.js"]` | the default command **when a container starts** |

`npm ci` installs exactly what `package-lock.json` says, and fails if the lock file and `package.json` disagree. That is what you want in a build. `--omit=dev` leaves out devDependencies.

Tags: `alpine` images are small (about a 50 MB download for Node), `slim` images are Debian with less inside, and the plain tag is big (several hundred MB, with compilers and tools).

### interview
An image is a read-only template made of layers, and a container is a running instance of it with its own writable layer. My Dockerfile starts from a pinned, small base image like node:22-alpine, sets a WORKDIR, copies the app, installs with npm ci so the lock file is respected, and starts the app with CMD in exec form.

### task
The expenses API is an Express app. `npm start` runs `node src/server.js`, which listens on port **3000**.

Fix the Dockerfile so that it:

1. starts from **Node 22 on Alpine** with a fixed tag;
2. works in the folder **`/app`**, set before anything is copied;
3. installs production dependencies with **`npm ci --omit=dev`**;
4. documents port **3000**;
5. starts with `node src/server.js` using `CMD` in **exec form** (a JSON array).

### hints
1. Look at each line in turn: the base image has no tag, there is no working folder, npm install ignores the lock file, and the start command is a plain string.
2. Pin the image as name, colon, tag. Put WORKDIR right after FROM. Write CMD as a JSON array with double quotes: the program first, then each argument as its own string.

## step cmd-entrypoint
title: CMD vs ENTRYPOINT
kind: predict
minutes: 3
answer: 1

### concept
Both say what runs when a container starts. The difference is what `docker run image <args>` does:

- **`CMD`** is the **default**. Arguments after the image name **replace** it completely.
- **`ENTRYPOINT`** is the **fixed** program. Arguments after the image name are **added** to it (and replace `CMD`).
- With both, `CMD` gives the default **arguments** for `ENTRYPOINT`.

`docker run --entrypoint sh image` replaces the entrypoint itself.

### interview
CMD is the default command and is replaced by any arguments given to docker run. ENTRYPOINT is the fixed executable, and docker run arguments are appended to it, replacing CMD. Used together, ENTRYPOINT is the program and CMD its default arguments, which is common for CLI-style images or a wrapper like tini.

### task
```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY . .
ENTRYPOINT ["node"]
CMD ["src/server.js"]
```

What runs with `docker run expenses-api src/worker.js`?

### choices
1. `node src/server.js`
2. `node src/worker.js`
3. `src/worker.js` on its own, which fails
4. `node src/server.js src/worker.js`

### why
Arguments after the image name replace `CMD`, and they are appended to `ENTRYPOINT`. So the container runs `node src/worker.js`. This is a handy way to run a worker or a one-off script from the same image.

## step exec-form
title: Exec form, PID 1 and signals
kind: code
lang: dockerfile
check: script
minutes: 6

### concept
`CMD` and `ENTRYPOINT` have two forms:

- **Exec form** `CMD ["node", "src/server.js"]`: Docker starts `node` directly. Node is **PID 1** and gets the signals.
- **Shell form** `CMD node src/server.js`: Docker runs `/bin/sh -c "node src/server.js"`. The **shell** is PID 1, and it does **not** pass `SIGTERM` on to Node.

`docker stop` sends `SIGTERM`, waits 10 seconds, then sends `SIGKILL`. With the shell form, your app never hears `SIGTERM`: no graceful shutdown, open requests are cut, and every stop takes 10 seconds. Avoid `npm start` too: npm is one more process between the signal and your app, and the official Node.js Docker guide advises running `node` directly.

Two more traps:

- `CMD ['node', 'server.js']` with **single quotes** is not valid JSON, so Docker quietly treats it as **shell form**.
- PID 1 is special in Linux: it gets **no default signal handlers** and must reap zombie processes. A tiny init like **tini** does both and forwards signals to your app. (`docker run --init` adds one too, but only if you remember the flag.)

### interview
I always write CMD and ENTRYPOINT in exec form, so my process gets SIGTERM directly; with the shell form, sh is PID 1 and doesn't forward signals, so docker stop waits ten seconds and kills the app. I run node directly rather than through npm, and I add a small init like tini as the entrypoint, because PID 1 has no default signal handling and must reap zombies.

### task
Fix the start of this image:

1. install **tini** with Alpine's package manager, without keeping the package index (`--no-cache`);
2. make **`/sbin/tini --`** the `ENTRYPOINT`, in exec form;
3. make `CMD` run **`node src/server.js`** directly, in exec form (no npm).

### hints
1. You need one more RUN line for the package, and the two start lines must be JSON arrays with double quotes.
2. Alpine installs packages with apk add; the flag that skips the package index cache is no-cache. The entrypoint array holds the tini path and a double dash; the command array holds node and the script path.
