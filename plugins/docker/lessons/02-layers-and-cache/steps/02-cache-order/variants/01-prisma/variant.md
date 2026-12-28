A NestJS API with **Prisma**. `npx prisma generate` reads `prisma/schema.prisma` and writes the database client into `node_modules`.

Reorder the build so that a change in `src/` reuses the cached install **and** the cached client:

1. copy `package.json`, `package-lock.json` and the **`prisma/`** folder;
2. run `npm ci`, then `npx prisma generate`;
3. then copy the rest and run `npm run build`.
