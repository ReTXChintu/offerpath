---
id: multi-stage
title: Multi-stage builds
order: 3
minutes: 16
interviewWeight: 3
topics: [docker, dockerfile, multi-stage builds, nestjs, next.js, image size]
---

## concept
A **multi-stage** Dockerfile has several `FROM` lines. Each one starts a new **stage** with a fresh filesystem. Only the **last** stage becomes the image you ship; earlier stages are thrown away, except what you copy out of them with `COPY --from=<stage>`.

```dockerfile
FROM node:22-alpine AS build      # stage 1: has the compilers, devDependencies, source
...
FROM node:22-alpine               # stage 2: the image you ship
COPY --from=build /app/dist ./dist
```

So the build tools, TypeScript, test libraries and source code stay in the build stage, and the final image is small and has less to attack. A NestJS image often shrinks from over 1 GB to a few hundred MB.

## step nest-multi-stage
title: A two-stage build for a NestJS API
kind: code
lang: dockerfile
check: script
minutes: 7

### concept
For a TypeScript API (NestJS, or Express with `tsc`):

**Build stage**, named with `AS build`:
1. copy the package files, `npm ci` (all dependencies: the build needs TypeScript and the Nest CLI);
2. copy the source, `npm run build` (writes `dist/`).

**Runtime stage**:
1. `ENV NODE_ENV=production` (frameworks and libraries run faster and safer with it);
2. copy the package files, `npm ci --omit=dev` (production dependencies only);
3. `COPY --from=build /app/dist ./dist`: only the compiled JavaScript;
4. `CMD ["node", "dist/main.js"]`.

With `COPY --from`, write the source path as it is **in the build stage**, from its root: `/app/dist`.

### interview
I use multi-stage builds: a build stage with all dependencies compiles the TypeScript, and the final stage starts from a clean base, installs only production dependencies and copies just the dist folder from the build stage. The shipped image has no compilers, devDependencies or source code, so it is smaller, faster to pull and has a smaller attack surface.

### task
Split this single-stage Dockerfile into **two stages**:

1. a stage named **`build`** that installs everything, copies the source and runs `npm run build`;
2. a final stage from `node:22-alpine` that sets `NODE_ENV=production`, installs **production dependencies only**, copies **`/app/dist`** from the build stage and starts `node dist/main.js`.

The final stage must not copy the source code or run the build.

### hints
1. Add AS and a name to the first FROM, then start a second FROM for the image you ship. Each stage needs its own WORKDIR.
2. In the final stage: set the environment variable, copy the package files, install without dev dependencies, then copy the dist folder from the build stage with the from flag, and keep the same CMD.

## step next-standalone
title: Next.js with standalone output
kind: code
lang: dockerfile
check: script
minutes: 6

### concept
Next.js can trace exactly which files the server needs. With `output: 'standalone'` in `next.config.ts`, `next build` writes `.next/standalone/`: a small `server.js` plus only the `node_modules` files it really uses. You do **not** need to install dependencies in the final stage at all.

Two folders are **not** in the standalone folder; copy them yourself:

| From the build stage | To |
|---|---|
| `/app/.next/standalone` | `./` (the app root) |
| `/app/.next/static` | `./.next/static` |
| `/app/public` | `./public` |

Then `CMD ["node", "server.js"]`. Set `HOSTNAME=0.0.0.0`: the server must listen on every interface in a container, or the published port reaches nothing.

### interview
For Next.js in Docker I set output standalone, so the build traces only the files the server needs. The final stage copies the standalone folder, plus .next/static and public, which aren't included, and runs node server.js with NODE_ENV production and HOSTNAME 0.0.0.0, with no npm install in the final stage at all.

### task
`next.config.ts` already has `output: 'standalone'`. Change the **final stage** so that it:

1. copies `/app/.next/standalone` to `./`, `/app/.next/static` to `./.next/static` and `/app/public` to `./public` from the `build` stage, and **not** the whole `/app`;
2. sets `NODE_ENV=production` and `HOSTNAME=0.0.0.0`;
3. starts with `node server.js` in exec form.

### hints
1. The final stage should copy three folders out of the build stage, not one big folder, and the standalone folder already contains its own server.
2. Use three COPY lines with the from flag, each with the full path in the build stage and the destination from the table. Set both environment variables with ENV, and run node with server.js.
