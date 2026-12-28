Make the final stage run **no npm at all** (no npm cache, a faster build, nothing to install at run time). Use **three stages**:

1. **`deps`**: copies the package files and runs `npm ci --omit=dev`;
2. **`build`**: copies the package files, runs `npm ci`, copies the source and runs `npm run build`;
3. the final stage from `node:22-alpine`: `NODE_ENV=production`, copies **`/app/node_modules` from `deps`** and **`/app/dist` from `build`**, and starts `node dist/main.js`.
