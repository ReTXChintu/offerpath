This project uses **pnpm** (its `package.json` has a `packageManager` field). Fix the workflow so that it:

1. runs on pushes to **`main`** and on every pull request;
2. installs pnpm with **`pnpm/action-setup`** (pinned to a version) **before** `actions/setup-node`, because setup-node's cache needs pnpm on the path;
3. sets up Node **22** with **`cache: pnpm`**;
4. installs with **`pnpm install --frozen-lockfile`** (fails if the lock file is out of date), then runs `pnpm test`.
