---
id: layers-and-cache
title: Layers and the build cache
order: 2
minutes: 18
interviewWeight: 3
topics: [docker, dockerfile, layers, build cache, dockerignore, npm ci]
---

## concept
Every `RUN`, `COPY` and `ADD` makes a **layer**: a saved snapshot of the files it changed. When you build again, Docker reuses a layer from the **cache** if the instruction and its inputs did not change:

- for `RUN`: the command text is the same (and every layer before it was reused);
- for `COPY`/`ADD`: the **content** of the copied files is the same (Docker hashes them).

The first instruction that misses the cache is rebuilt, and **so is every instruction after it**. So the order of your Dockerfile decides how fast your builds are: put what changes rarely at the top, and what changes often at the bottom.

## step cache-bust
title: What runs again?
kind: predict
minutes: 3
answer: 1

### concept
The cache works top to bottom. Once one step misses, every step below it runs again, even if its own text did not change, because its input (the layer below) is new.

### interview
Docker caches each layer and reuses it while the instruction and its inputs are unchanged; for COPY that means the hashes of the copied files. Once one layer misses, every layer after it is rebuilt, so I order the Dockerfile from what changes least to what changes most.

### task
```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY . .
RUN npm ci --omit=dev
CMD ["node", "src/server.js"]
```

You built this image once. Then you change one line in `src/routes.js` and build again. Which steps run again?

### choices
1. Only `COPY . .`
2. `COPY . .` and `RUN npm ci`, the slow one
3. Every step, from `FROM`
4. None: Docker only rebuilds when the Dockerfile changes

### why
`COPY . .` hashes every file it copies, and `src/routes.js` changed, so it misses the cache. `RUN npm ci` comes after it, so it runs again too: a full install of every package for a one-line change. The next step fixes that.

## step cache-order
title: Copy the package files first
kind: code
lang: dockerfile
check: script
minutes: 5

### concept
The fix is to copy only what the install needs, install, and **then** copy the rest:

1. `COPY package.json package-lock.json ./` (or `COPY package*.json ./`);
2. `RUN npm ci`;
3. `COPY . .`.

Now a code change misses the cache only at step 3. The install layer is reused until `package.json` or the lock file changes. A build that took two minutes now takes seconds.

The same idea works for every stack: `requirements.txt` before Python code, `go.mod` and `go.sum` before Go code, `pom.xml` before Java code.

### interview
To make the dependency install cacheable, I copy only package.json and package-lock.json first, run npm ci, and copy the source code after that. A code change then only invalidates the last COPY, and the install layer is reused until the dependencies change.

### task
Reorder this Dockerfile so that a change in `src/` does **not** run `npm ci` again:

1. copy **only** `package.json` and `package-lock.json` into `/app`;
2. run `npm ci --omit=dev`;
3. then copy the rest of the project.

Keep the base image, the WORKDIR and the CMD.

### hints
1. The install needs only the two package files. Everything else can come after it.
2. Add a COPY for the two package files (a wildcard works) before the RUN, and move the copy of the whole folder below the RUN.

## step dockerignore
title: Keep the build context clean with .dockerignore
kind: code
lang: dockerignore
check: script
minutes: 6

### concept
`docker build .` first sends the **build context** (the folder `.`) to the builder. Without a `.dockerignore`, that includes `node_modules` (hundreds of MB, built for your OS, not the image's), `.git`, logs and **your `.env` with real secrets**. `COPY . .` would then put all of that into the image.

`.dockerignore` lists what to leave out, one pattern per line:

| Pattern | Leaves out |
|---|---|
| `node_modules` | the folder and everything in it |
| `*.log` | `.log` files **in the root only** |
| `**/*.log` | `.log` files in **any** folder |
| `.env*` | `.env`, `.env.local`, `.env.production` … |
| `!.env.example` | an **exception**: keep this one |
| `# text` | a comment |

The **last** pattern that matches a file decides. So an exception (`!`) must come **after** the pattern it makes an exception to.

### interview
The .dockerignore keeps the build context small and safe: I leave out node_modules, because dependencies are installed inside the image for its own platform, plus .git, logs, coverage and every .env file, so secrets never reach an image layer. Exceptions with an exclamation mark come last, because the last matching pattern wins.

### task
Write the `.dockerignore` for the expenses API. Leave out:

- `node_modules/` and `.git/`;
- `.env` **and every other `.env.*` file**, but **keep** `.env.example`;
- every `.log` file, in **any** folder (there is one in `src/`);
- `coverage/` and `dist/` (the image builds its own).

`package.json`, `package-lock.json`, the `Dockerfile` and everything in `src/` must still be sent. The checks test your patterns against the project's real file list.

### hints
1. A star in a pattern does not cross folders. To match a name in any folder, start the pattern with two stars and a slash.
2. Cover all env files with one pattern that has a star after the dot, then write an exception line with an exclamation mark for the example file, below it.

## step one-run
title: One RUN for apt-get
kind: code
lang: dockerfile
check: script
minutes: 4

### concept
A layer stores the files a step **added**. Deleting files in a **later** step hides them but does not shrink the image: they are still in the earlier layer.

So on Debian-based images (`node:22-bookworm-slim`), install system packages in **one** `RUN`:

- `apt-get update && apt-get install -y …` together, so the package list is never stale (a cached `update` layer and a newer `install` is a classic bug);
- `--no-install-recommends`, so you get only what you asked for;
- `rm -rf /var/lib/apt/lists/*` **in the same `RUN`**, so the package lists never reach a layer.

Join commands with `&&`: with `;` a failed step does not stop the build.

### interview
Each RUN creates a layer, and files deleted in a later layer still take space in the image. So I install system packages in a single RUN: apt-get update and install together with --no-install-recommends, and I remove the apt lists in the same command, chained with double ampersands so a failure stops the build.

### task
This image needs `python3`, `make` and `g++` to build a native npm module. Turn the three `apt-get` lines into **one** `RUN` that:

1. runs `apt-get update` and `apt-get install -y --no-install-recommends python3 make g++`;
2. removes `/var/lib/apt/lists/*`;
3. chains the commands with `&&`.

### hints
1. Three RUN lines make three layers, and the delete in the third does not shrink the first two.
2. Write a single RUN with the update, the install with its two flags, and the removal of the apt lists folder, joined by double ampersands. A backslash at a line end lets you split it over several lines.
