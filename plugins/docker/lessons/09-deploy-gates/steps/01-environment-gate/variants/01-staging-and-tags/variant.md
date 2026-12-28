Release in two places:

1. **`staging`**: a job that deploys every **push to `main`** into the environment **`staging`**, after `test`;
2. **`production`**: a job that deploys **version tags** (`v1.4.0`) into the environment **`production`**, after `test`. Add `tags: ['v*']` to the push trigger, and check the ref with `startsWith(github.ref, 'refs/tags/v')`;
3. each job is in a concurrency group named after its environment, without cancelling a running deploy.

Remove the old `deploy` job.
