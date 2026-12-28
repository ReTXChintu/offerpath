You are on `main`. Merge `feature/upgrade-express` into it. Both branches changed `deps.txt`: `main` moved `zod` to 3.25, and the feature moved `express` to 5.1 and `zod` to 3.24.

Resolve the conflict so that `deps.txt` is exactly:

```text
express 5.1
zod 3.25
pino 9.6
```

(the feature's `express`, and `main`'s newer `zod`.) Then finish the merge with a merge commit.
