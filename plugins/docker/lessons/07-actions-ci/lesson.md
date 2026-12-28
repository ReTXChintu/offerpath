---
id: actions-ci
title: "GitHub Actions: a CI workflow"
order: 7
minutes: 20
interviewWeight: 3
topics: [ci/cd, ci, github actions, workflows, matrix, cache, needs]
---

## concept
A **workflow** is a YAML file in `.github/workflows/`. Its parts:

```yaml
name: CI
on: [push, pull_request]       # triggers: when it runs
jobs:
  test:                        # a job: runs on its own fresh machine (a runner)
    runs-on: ubuntu-latest
    steps:                     # steps run in order, in one job
      - uses: actions/checkout@v7      # an action: reusable code, pinned to a version
      - run: npm test                  # a shell command
```

- **Jobs run in parallel** by default, each on a clean runner. `needs:` makes one wait for others.
- **Steps** in a job share the machine and its files.
- `uses: owner/repo@ref` runs an action. Pin the ref to a **version tag** (`@v7`) or, for the strictest setups, a full commit SHA; never a branch like `@main`, which can change under you.
- `${{ … }}` is an **expression**: `${{ matrix.node }}`, `${{ secrets.TOKEN }}`, `${{ github.ref }}`.

The checks read your workflow against SchemaStore's GitHub workflow schema (the one editors use), then check each step's points.

## step first-workflow
title: Test every push and pull request
kind: code
lang: yaml
check: script
minutes: 6

### concept
A CI workflow for a Node project:

1. **checkout** the code (`actions/checkout`): the runner starts empty;
2. **setup-node** with a Node version and `cache: npm`: it caches npm's download folder, keyed on `package-lock.json`, so installs are faster;
3. **`npm ci`**: a clean install from the lock file;
4. **`npm test`** (and lint, type check, build).

Triggers: `push` with `branches: [main]` checks what lands on main; `pull_request` checks every pull request before it is merged, and its result shows on the pull request.

### interview
My CI workflow runs on every pull request and on pushes to main. The job checks out the code, sets up Node with the npm cache, installs with npm ci from the lock file and runs lint, tests and the build, so a broken change is caught before it is merged. Actions are pinned to a version, never to a branch.

### task
Fix `.github/workflows/ci.yml` so that:

1. it runs on pushes to **`main`** and on **every pull request**;
2. `actions/checkout` is pinned to a version, not `main`;
3. after checkout, **`actions/setup-node`** installs Node **22** with the **npm cache**;
4. dependencies are installed with **`npm ci`**, then `npm test` runs.

### hints
1. The on key can be a map of events: one with a list of branches, one with nothing under it. A version tag looks like v and a number.
2. Add a uses step for setup-node between checkout and the install, with a with block that has the Node version and the cache name. Replace the install command with the clean install.

## step matrix
title: A matrix of Node versions and systems
kind: code
lang: yaml
check: script
minutes: 5

### concept
A **matrix** runs the same job once for every combination of values:

```yaml
strategy:
  fail-fast: false
  matrix:
    node-version: [22, 24]
    os: [ubuntu-latest, windows-latest]
runs-on: ${{ matrix.os }}
```

That is 2 × 2 = **4 jobs**, in parallel. Use `${{ matrix.node-version }}` and `${{ matrix.os }}` inside the job.

`fail-fast` is **true** by default: when one combination fails, GitHub cancels the others. Set it to `false` to see every failure at once (often more useful for a library). `include:` adds one extra combination, `exclude:` removes one.

### interview
For a library or a tool I test with a matrix, for example two Node versions on Linux and Windows, which GitHub runs as parallel jobs. I set fail-fast to false so one failure doesn't cancel the rest and I see every broken combination, and I use include and exclude for special cases.

### task
Change the `test` job so that it runs on **Node 22 and 24**, on **`ubuntu-latest` and `windows-latest`**:

1. a `strategy.matrix` with `node-version` and `os`;
2. `runs-on` and setup-node's `node-version` come **from the matrix**;
3. one failing combination does **not** cancel the others.

### hints
1. The matrix goes under a strategy key in the job. Each value list becomes a variable you read with the matrix context.
2. Replace the fixed runner and the fixed version with expressions that read the two matrix values, and set the strategy's fail-fast to false.

## step needs-if
title: What runs when a job fails?
kind: predict
minutes: 3
answer: 1

### concept
`needs:` builds a graph of jobs:

- a job starts when every job it `needs` has **succeeded**;
- if one of them fails (or is skipped), the job is **skipped**, and so is everything that needs it;
- an `if:` on the job changes that: `if: always()` runs it whatever happened, `if: failure()` only when something it needs failed, `if: success()` is the default.

### interview
needs turns jobs into a graph: a job waits for the jobs it needs and is skipped if any of them fails, which skips everything downstream too. Status functions in an if change that; I use always() or failure() for clean-up and notification jobs, so they still run after a failure.

### task
```yaml
jobs:
  lint:
    runs-on: ubuntu-latest
    steps: [{ run: npm run lint }]
  test:
    runs-on: ubuntu-latest
    steps: [{ run: npm test }]
  deploy:
    needs: [lint, test]
    runs-on: ubuntu-latest
    steps: [{ run: ./deploy.sh }]
  notify:
    needs: deploy
    if: always()
    runs-on: ubuntu-latest
    steps: [{ run: ./notify.sh }]
```

`lint` passes and `test` fails. What happens to `deploy` and `notify`?

### choices
1. `deploy` runs, because `lint` passed; `notify` runs
2. `deploy` is skipped; `notify` still runs
3. `deploy` and `notify` are both skipped
4. Everything stops at once and `lint` is cancelled

### why
`deploy` needs both jobs, and `test` failed, so `deploy` is skipped. `notify` needs `deploy`, which would normally skip it too, but `if: always()` makes it run anyway. That is how a "tell the team" job runs after a failed pipeline.

## step cache-build
title: Cache the build with actions/cache
kind: code
lang: yaml
check: script
minutes: 6

### concept
`actions/cache` saves a folder at the end of a job and restores it at the start of the next run:

```yaml
- uses: actions/cache@v6
  with:
    path: .next/cache
    key: ${{ runner.os }}-nextjs-${{ hashFiles('**/package-lock.json') }}-${{ hashFiles('**/*.ts', '**/*.tsx') }}
    restore-keys: |
      ${{ runner.os }}-nextjs-${{ hashFiles('**/package-lock.json') }}-
```

- **`key`**: an exact match restores that cache. `hashFiles()` makes the key change when those files change.
- **`restore-keys`**: if there is no exact match, the newest cache whose key **starts with** this prefix is restored (a partial hit: most of the work is reused), and a new cache is saved under the full key at the end.
- `runner.os` keeps Linux and Windows caches apart.

`setup-node`'s `cache: npm` already caches npm's downloads. Use `actions/cache` for other things: a framework's build cache (Next.js's `.next/cache`), Playwright browsers, a Turborepo cache.

### interview
actions/cache restores a folder by a key, usually the OS plus a hash of the lock file and the sources, so the cache changes exactly when its inputs do. Restore-keys is a prefix fallback, so a near match still saves most of the work. I let setup-node cache npm downloads and use actions/cache for things like the Next.js build cache.

### task
This Next.js project builds in CI. Before the **`npm run build`** step, add an **`actions/cache`** step (pinned to a version) that caches **`.next/cache`**, with:

1. a `key` made of `runner.os`, the hash of `package-lock.json` and the hash of the source files;
2. a `restore-keys` prefix: the same key **without** the source hash, so a code change still restores a near cache.

### hints
1. The cache step must come after checkout and before the build, with a path, a key and a restore-keys value under with.
2. Build the key from the runner OS, a fixed word, and two hashFiles calls (the lock file, then the sources). The restore key is the first part of that key, up to and including the dash before the source hash.
