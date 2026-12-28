---
id: pull-requests
title: Pull requests and code review
order: 11
minutes: 12
interviewWeight: 2
topics: [git, pull requests, code review, github, gitlab, force-with-lease]
---

## step pr-hygiene
title: A pull request people like to review
kind: read
minutes: 4

### concept
Most teams merge through **pull requests** (GitHub) or **merge requests** (GitLab). Interviewers ask how you work in one, because it shows how you work with people.

**Before you open it**

- **Small and focused**: one change, ideally under about 400 changed lines. Big PRs get slow, shallow reviews. Split refactors from features, and big features behind a feature flag.
- **Up to date** with `main` (rebase your own branch, or merge `main` into it) and **CI green**.
- **Review it yourself first**: read your own diff on the PR page; remove debug logs and commented-out code.
- Clean commits: squash "wip" ones, or plan to use "Squash and merge".

**The description**

- **What** changed and **why** (link the ticket);
- **How to test** it: steps, test data, screenshots or a short video for UI;
- **Risks**: migrations, config changes, what to watch after deploy;
- open questions for the reviewer. Open a **draft PR** early to get feedback on the approach.

**While it is in review**

- Answer every comment: fix it, or explain why not. "Done in 3f2a9c1" helps.
- Push **new commits** (or `--fixup` commits) for review changes, so reviewers see what changed since their last look. Squash at merge time.
- If you must rewrite a pushed branch (a rebase), use `git push --force-with-lease`, never plain `--force`.

**When you review**

- Comment on the **code**, not the person; ask questions ("What happens if the list is empty?") rather than give orders.
- Say **why**, and how important it is: prefix small things with "nit:", and separate "must fix" from "suggestion".
- Praise good parts too. Review within a day: a waiting PR blocks a teammate.
- Big disagreements: talk (a call) instead of a long comment thread.

### interview
I keep pull requests small and focused, up to date with main and green in CI, and I review my own diff first. The description says what and why, how to test it, with screenshots for UI, and any risks. During review I answer every comment and push follow-up commits so reviewers see what changed. When I review, I comment on the code and not the person, explain why, mark nits as nits, and try to review within a day.

## step review-changes
title: "Predict: updating a PR under review"
kind: predict
minutes: 3
answer: 0

### concept
Rewriting a branch that is under review has two costs: reviewers lose track of what changed since their last look, and if a teammate pushed to the same branch, a plain `git push --force` deletes their commits.

`git push --force-with-lease` only overwrites the remote branch if it is still where you last saw it; if someone pushed in between, it refuses, and you fetch and look first.

### interview
During a review I add new commits for the requested changes, so the reviewer can see exactly what changed, and the branch is squashed when it's merged. If I do have to rebase a pushed branch, I push with force-with-lease, which refuses to overwrite commits I haven't seen.

### task
Your PR has review comments. A teammate also pushed one commit to the same branch an hour ago. You fixed the comments locally. What is the best next step?

### choices
1. Pull the teammate's commit, add your fixes as new commits and push normally; squash when the PR is merged
2. Rebase onto `main` and run `git push --force`
3. Close the PR and open a new one with the fixes
4. Merge the PR now and fix the comments in a later PR

### why
New commits keep the review easy to follow and never lose the teammate's work. A plain force push would delete their commit from the remote branch. Opening a new PR loses the discussion, and merging with open comments skips the review.

## step explain-pr
title: "Explain: how do you work with pull requests?"
kind: explain
minutes: 4
keyPoints: [small and focused PRs, a description with what and why and how to test, self-review and green CI before asking for review, review comments about the code and not the person, explain why and mark nits, answer every comment]

### concept
Interviewers often ask this as an open question: "How do you make your pull requests easy to review?" or "How do you give code review feedback?". A good answer covers both sides, the author and the reviewer, with one or two concrete habits each.

### interview
I keep PRs small and focused, with a description of what and why, how to test it and any risks. I review my own diff and make CI green before asking anyone. When I review, I'm kind and specific: I comment on the code, explain why, ask questions, mark nits as optional, and I answer every comment on my own PRs.

### prompt
An interviewer asks: "How do you make your pull requests easy to review, and how do you review other people's code?" Answer in a few sentences, as you would say it.
