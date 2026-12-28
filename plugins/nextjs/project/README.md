# Your Next.js project

This is the Next.js 16 app the Next.js lessons check. Offerpath runs `next dev`
for it and writes each step's files here before a check, so you can also edit
them in VS Code: the step's files are named at the top of each editor section
(`// ==== file: … ====`).

- `app/exercises/NN-*/` — the exercises (the folder numbers are the exercise numbers).
- `proxy.ts` — the proxy (Next 16's new name for middleware), used by two steps.
- `cache-lab/` — a second small app with `cacheComponents: true` ("use cache").
- `lib/`, `data/` — the fake data layer the exercises read.
- `.env.development` — demo values for the environment variables lesson (not secrets).
- `app/offerpath-sync/` — written before each check; ignore it.

A check puts the step's own exercise folder back to its starting files, except
the files of the step, so keep your work in the files the step names.
