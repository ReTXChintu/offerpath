---
id: rebase
title: Rebase and the golden rule
order: 5
minutes: 15
interviewWeight: 3
topics: [git, rebase, merge vs rebase, force push, force-with-lease]
---

## step golden-rule
title: "Predict: when is rebase safe?"
kind: predict
minutes: 3
answer: 0

### concept
`git rebase main` (run on your feature branch) takes the feature's commits, sets them aside, moves the branch to the tip of `main`, and **replays** the commits one by one on top. The result is a straight line, as if you had started the feature today.

The replayed commits are **new commits with new hashes**, even when their changes are the same. That is why rebase is called "rewriting history".

**Merge vs rebase:**

- **merge** keeps history as it happened and adds a merge commit; it never changes existing commits;
- **rebase** gives a clean, linear history, but changes the commits it replays.

**The golden rule:** never rebase commits that other people already have (a shared branch like `main` or `release`, or anything someone else pulled). They would still have the old commits, and their next pull brings back duplicates and conflicts. Rebase your **own**, local or not-yet-shared feature branch. After rebasing a branch you already pushed for your own PR, push with `git push --force-with-lease`: unlike `--force`, it refuses if someone else pushed to that branch meanwhile.

### interview
Rebase replays my commits on top of another branch, giving a linear history, but the commits get new hashes. Merge keeps the real history and adds a merge commit. The golden rule is to never rebase commits others already have, like main or a shared branch. I rebase my own feature branch to update it, and if it was already pushed for my PR I use force-with-lease, which refuses to overwrite someone else's new commits.

### task
Which branch is safe to rebase?

### choices
1. Your own feature branch that nobody else has pulled
2. `main`, which the whole team pulls from
3. A `release/2.4` branch that three people push to
4. Any branch, as long as you push with `--force`

### why
Only commits that nobody else has can be rewritten without trouble. Rebasing a shared branch leaves everyone else with the old commits; `--force` doesn't fix that, it only overwrites the remote and can even delete a teammate's work.

## step rebase-onto-main
title: Update your branch with rebase
kind: code
lang: shell
check: script
minutes: 4

### concept
The everyday use: your feature branch started a few days ago and `main` has moved on. Before opening the PR, bring it up to date:

```text
git switch feature/export
git rebase main
```

Your commits now sit on top of the latest `main`, in the same order. If the PR is merged later, it can even be a fast-forward.

`git log --oneline --graph --all` before and after shows the difference: the fork in the history becomes a straight line.

### interview
To update my feature branch I switch to it and rebase it onto main: my commits are replayed on top of the latest main, in order, so the PR shows only my changes and history stays linear. I only do this on my own branch.

### task
`feature/export` was branched from an older `main`. Since then `main` got two new commits.

Rebase `feature/export` onto `main`, so its two commits come right after the latest `main` commit. `main` must not change.

### hints
1. Rebase works on the branch you are on: switch to the feature branch first.
2. Then rebase it onto main. Look at the graph before and after.

## step rebase-conflict
title: A conflict during a rebase
kind: code
lang: shell
check: script
minutes: 6

### concept
A rebase can stop with a conflict too, at the commit that clashes. Then:

1. fix the file (remove the markers);
2. `git add <file>`;
3. `git rebase --continue`: Git commits the fixed version (with the original message) and goes on with the next commits.

`git rebase --abort` puts the branch back as it was before the rebase. `git rebase --skip` drops the current commit, which is rarely what you want.

Remember: during a rebase, `HEAD` (the top part of the conflict) is the branch you rebase **onto**, and the bottom part is your own commit being replayed.

### interview
When a rebase stops on a conflict, I fix the file, git add it and run rebase --continue, which keeps the commit's message and replays the rest. abort brings everything back to before the rebase. I keep in mind that in a rebase the HEAD side is the base branch and the other side is my commit.

### task
Rebase `feature/docs` onto `main`. Its first commit changed the same line of `docs/setup.md` as `main` did, so the rebase stops.

Resolve the conflict so that `docs/setup.md` is exactly:

```text
# Setup
Install Node 22 (LTS).
Run npm install.
```

(main's Node 22, with the feature's "(LTS)" note.) Then continue the rebase until it finishes.

### hints
1. Switch to the feature branch and rebase it. When it stops, cat the file to see both sides.
2. Write the resolved file with a here-document, git add it, then tell the rebase to continue (not commit).
