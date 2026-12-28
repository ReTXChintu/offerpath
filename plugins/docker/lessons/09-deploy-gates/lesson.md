---
id: deploy-gates
title: Deploy gates and reusable workflows
order: 9
minutes: 14
interviewWeight: 2
topics: [ci/cd, continuous deployment, github actions, environments, deploy, reusable workflows]
---

## concept
**Continuous integration** checks every change. **Continuous delivery** keeps every change on `main` ready to release; **continuous deployment** releases it automatically. Either way, the deploy step needs guard rails:

- it runs only for the right branch or tag, and only after the tests passed;
- production secrets are only available to the deploy job;
- a person can approve a production deploy, and deploys never overlap.

GitHub Actions does that with **environments**.

## step environment-gate
title: A gated production deploy
kind: code
lang: yaml
check: script
minutes: 7

### concept
An **environment** (Settings → Environments, for example `production`) adds rules to every job that names it:

```yaml
deploy:
  needs: test
  if: github.event_name == 'push' && github.ref == 'refs/heads/main'
  environment:
    name: production
    url: https://api.example.com
```

- **Required reviewers**: the job waits until one of them approves it in the Actions tab. This is the deploy gate.
- **Environment secrets**: secrets saved on the environment are given **only** to jobs that use it, and only after approval.
- **Deployment branches**: only `main` (or tags) may deploy to it.
- A wait timer, and the `url` shown on the run and the pull request.

The rules live in the repository settings, not in the YAML; the YAML only names the environment. `needs` and `if` make sure the job runs only after the tests, on the right branch.

### interview
My deploy job needs the test job, runs only for pushes to main, and names the production environment. The environment holds the production secrets and has required reviewers, so the deploy waits for a person's approval and the secrets are released only to that approved job. A concurrency group per environment stops two deploys from overlapping.

### task
Gate the `deploy` job:

1. it runs only after **`test`** has passed;
2. only for a **push to `main`** (not for pull requests or other branches);
3. in the environment **`production`** with the url `https://api.example.com`;
4. in the concurrency group **`production`**, without cancelling a running deploy;
5. the `DEPLOY_KEY` secret reaches the script through an **environment variable**, not inside the script text.

### hints
1. The job needs a needs key, an if condition with two parts, an environment with a name and a url, and a concurrency group like in the last lesson.
2. The condition compares the event name with push and the ref with the full name of the main branch, joined with a double ampersand. Move the secret into the step's env and use the variable in the run line.

## step reusable-workflows
title: Reusable workflows and composite actions
kind: read
minutes: 4

### concept
When three services have the same deploy steps, don't copy them. Two ways to share:

**A reusable workflow** is a whole workflow other workflows can call. It declares `on: workflow_call` with its inputs and secrets:

```yaml
# .github/workflows/deploy.yml
on:
  workflow_call:
    inputs:
      environment: { type: string, required: true }
    secrets:
      DEPLOY_KEY: { required: true }
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: ${{ inputs.environment }}
    steps:
      - run: ./scripts/deploy.sh
        env:
          DEPLOY_KEY: ${{ secrets.DEPLOY_KEY }}
```

The caller uses it as a **job** (no `runs-on`, no `steps`):

```yaml
jobs:
  deploy-staging:
    needs: test
    uses: ./.github/workflows/deploy.yml     # or owner/repo/.github/workflows/deploy.yml@v1
    with:
      environment: staging
    secrets: inherit                          # pass the caller's secrets on
```

**A composite action** (`action.yml` with `runs: using: composite`) bundles **steps**, used as one step inside a job with `uses:`. Use it for "set up Node, install, cache" style snippets.

| | Reusable workflow | Composite action |
|---|---|---|
| Used as | a job | a step |
| Can have | several jobs, `runs-on`, environments | only steps |
| Secrets | `secrets:` or `secrets: inherit` | through inputs |

### interview
To avoid copying pipelines between repositories I use reusable workflows, which declare on workflow_call with typed inputs and secrets and are called as a job with uses, with, and secrets inherit. For smaller shared snippets, like setting up Node and caching, I write a composite action, which is used as a single step.

## step pipeline-story
title: "Explain it: your CI/CD pipeline"
kind: explain
minutes: 5
keyPoints: [lint and tests run on every pull request and must pass before merge, the image is built once and tagged with the commit SHA, the image is pushed to a registry with a short-lived token, deploys run only from main and wait for an approval on the production environment, rollback means deploying the previous image tag]

### concept
"Walk me through your CI/CD pipeline" is one of the most common DevOps questions for a backend or full-stack role. A strong answer follows the path of one change from a pull request to production, and says **why** each guard is there. Speak for about a minute.

### prompt
An interviewer asks: "Walk me through the CI/CD pipeline you would set up for a Node.js API that runs in Docker." Explain it from a pull request to production, and say how you would roll back a bad release.
