---
id: branches
title: Branches and merging
order: 3
minutes: 16
interviewWeight: 3
topics: [git, branch, git switch, merge, fast-forward, merge commit]
---

## step create-branch
title: Work on a feature branch
kind: code
lang: shell
check: script
minutes: 4

### concept
A **branch** is just a movable name for a commit. Making one is instant and copies nothing. **HEAD** says which branch you are on; each new commit moves that branch forward.

- `git switch -c feature/search` creates a branch where you are and switches to it (`git checkout -b` is the older spelling);
- `git switch main` goes back; Git changes your files to match that branch;
- `git branch` lists branches, `git branch -v` with their last commit.

Teams keep `main` always working and do each change on a short-lived **feature branch**, merged back through a pull request.

### interview
A branch in Git is a lightweight pointer to a commit, and HEAD points to the branch I'm on, so new commits move that branch. I start each task on a short-lived feature branch from an up-to-date main, so main stays deployable and the change goes in through a reviewed pull request.

### task
You are on `main`.

1. Create a branch `feature/search` and switch to it.
2. Write the file `search.js` with this one line: `export const search = (q) => [];`
3. Commit it with the message `Add search endpoint`.
4. Switch back to `main`.

`main` itself must not change.

### hints
1. One switch command can create the branch and move you onto it.
2. Write the file with echo and a > redirect, put the code in single quotes, then add and commit as usual. Switch back at the end.

## step ff-or-merge-commit
title: "Predict: fast-forward or merge commit?"
kind: predict
minutes: 3
answer: 0

### concept
`git merge feature` brings the feature's commits into the branch you are on. There are two cases:

- **Fast-forward**: your branch has **no new commits** since the feature started. Git just moves your branch name forward to the feature's last commit. No new commit is made, and history stays a straight line.
- **Merge commit** (a three-way merge): **both** branches have new commits. Git combines them and makes a **merge commit** with **two parents**.

You can choose: `--ff-only` refuses anything but a fast-forward (it fails instead), and `--no-ff` always makes a merge commit, even when a fast-forward is possible, so the history shows that a feature was merged as a group.

### interview
If my branch hasn't moved since the feature branched off, merge is a fast-forward: Git only moves the pointer and no merge commit is made. If both sides have new commits, Git does a three-way merge and creates a merge commit with two parents. Teams choose with --ff-only for a linear history or --no-ff to keep every feature visible as a merge.

### task
`feature/profile` has three new commits. `main` has **no** new commits since the feature branched off. On `main` you run `git merge feature/profile`. What happens?

### choices
1. `main` moves forward to the feature's last commit; no new commit is made
2. Git makes a merge commit with two parents
3. Git stops with a merge conflict
4. The three commits are copied onto `main` with new hashes

### why
`main` has nothing new, so there is nothing to combine: Git fast-forwards the `main` pointer. A merge commit appears only when both sides moved, or when you ask for one with `--no-ff`. New hashes come from rebase or cherry-pick, not from merge.

## step fast-forward
title: Merge with a fast-forward and clean up
kind: code
lang: shell
check: script
minutes: 4

### concept
After a feature is merged, delete its branch: `git branch -d feature/profile`. The small `-d` refuses to delete a branch that is not merged yet, which protects you from losing work; `-D` forces it.

`git merge --ff-only <branch>` merges only if it can fast-forward. Many teams use it (or a "rebase and merge" button) to keep `main` a straight line.

### interview
When main hasn't moved I merge with --ff-only so history stays linear, then delete the branch with branch -d, which refuses if the branch isn't fully merged. Capital -D forces it, so I only use that for work I really want to throw away.

### task
You are on `main`. `feature/profile` has two new commits and `main` has none.

1. Merge `feature/profile` into `main` as a **fast-forward** (no merge commit).
2. Delete the `feature/profile` branch.

### hints
1. You are already on main. Merge has an option that allows only a fast-forward.
2. After the merge, the safe delete option of git branch works because the branch is fully merged.

## step no-ff
title: Keep a merge commit with --no-ff
kind: code
lang: shell
check: script
minutes: 4

### concept
Some teams want every feature to appear as **one merge commit** on `main`, even when a fast-forward was possible: `git merge --no-ff feature/cart`. The merge commit's **first parent** is the old `main`, its **second parent** is the feature's last commit. `git log --first-parent main` then reads like a list of merged features, and `git revert -m 1 <merge>` can undo a whole feature at once.

Without an editor, Git uses its default message for the merge commit: `Merge branch 'feature/cart'`.

### interview
--no-ff always creates a merge commit, with the old main as first parent and the feature as second parent. It keeps each feature grouped in history, so log --first-parent shows one line per feature and one revert of the merge commit undoes the whole feature.

### task
You are on `main`, which has not moved since `feature/cart` started. Merge `feature/cart` into `main` **with a merge commit** (the team rule), using Git's default message.

### hints
1. A plain merge would fast-forward here. Merge has an option that refuses to fast-forward.
2. Without -m, Git uses its default message, which is what you want.
