A **Next.js** app. Write its `.dockerignore` so that the build context leaves out:

- `.next/` and `out/` (build output: the image builds its own), `node_modules/` and `.git/`;
- every **`.env*.local`** file (your own secrets), but **not** `.env.production` (no secrets; Next.js reads it at build time) and not `.env.example`;
- `.DS_Store` files in **any** folder.

`package.json`, `package-lock.json`, `next.config.ts`, `app/` and `public/` must still be sent.
