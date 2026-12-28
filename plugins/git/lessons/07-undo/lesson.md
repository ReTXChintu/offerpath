---
id: undo
title: "Undo: reset, revert and reflog"
order: 7
minutes: 20
interviewWeight: 3
topics: [git, git reset, soft, mixed, hard, git revert, reflog, undo]
---

## step reset-modes
title: "Predict: reset --soft, --mixed, --hard"
kind: predict
minutes: 4
answer: 0

### concept
`git reset <commit>` moves your **branch** back to `<commit>`. Its mode says what happens to the changes of the commits you "undo":

| Mode | Branch moves | Index | Working tree | The undone changes are… |
|---|---|---|---|---|
| `--soft` | yes | kept | kept | **staged**, ready to commit again |
| `--mixed` (the default) | yes | reset | kept | in your files, **not staged** |
| `--hard` | yes | reset | reset | **gone** from the files |

`HEAD~1` means "one commit before HEAD", `HEAD~3` three before.

**reset vs revert:**

- `reset` rewrites history: the commits disappear from the branch. Use it only on commits you have **not pushed**.
- `git revert <commit>` makes a **new** commit that undoes the changes of `<commit>`. History only grows, so it is safe on shared branches like `main`.

### interview
reset moves the branch back. Soft keeps the undone changes staged, mixed, the default, keeps them in the working tree unstaged, and hard throws them away. Reset rewrites history, so I only use it on local commits. For a commit that's already pushed I use git revert, which adds a new commit that undoes it and keeps history intact.

### task
You run `git reset --soft HEAD~1`. Where are the changes of the commit you undid?

### choices
1. Staged in the index, ready to commit again
2. In the working tree, but not staged
3. Gone
4. Still in the commit; only the message is removed

### why
`--soft` moves only the branch. The index and your files keep the commit's content, so the changes show as staged in `git status`. `--mixed` would unstage them, and `--hard` would delete them.

## step reset-local
title: Throw away local commits
kind: code
lang: shell
check: script
minutes: 4

### concept
Your last commits were an experiment that failed and you never pushed them. `git reset --hard HEAD~N` moves the branch back N commits and makes the files match, as if the commits never happened.

`--hard` also throws away **uncommitted** changes in tracked files, so look at `git status` first. (And if you regret it: the next step shows how `git reflog` gets the commits back.)

### interview
For local commits I don't want, I reset hard to the commit before them, after checking git status for uncommitted work. Because the commits were never pushed, rewriting is safe, and reflog can still recover them for a while if I change my mind.

### task
The last **two** commits on `main` ("Try a new cache layer" and "Tune the cache") broke the app, and they were never pushed. Remove them completely: `main` must end at "Add product list", with a clean working tree.

### hints
1. Count how many commits back you need to go from HEAD.
2. The reset mode that also resets the files is the one you want here.

## step revert-shared
title: Undo a pushed commit with revert
kind: code
lang: shell
check: script
minutes: 5

### concept
Once a commit is on a shared branch, don't rewrite it. `git revert <commit>` makes a new commit with the **opposite** change. Without an editor, Git uses its default message: `Revert "<original message>"`, with a line "This reverts commit <hash>." in the body.

`<commit>` can be any commit, not only the last: `git revert HEAD~1`, or a hash from `git log --oneline`. Then push the new commit as usual.

In this step the repository has a **remote** called `origin` (a repository in the folder next to yours, like GitHub would be). `git push origin main` sends your new commits there; `git log --oneline origin/main` shows what the remote had at your last fetch or push.

### interview
For a commit that's already on a shared branch I use git revert: it adds a commit that undoes the change, so nobody's history is rewritten and I can push normally. The revert itself can be reverted later to bring the change back.

### task
`main` is already pushed to `origin`. The commit "Switch prices to cents" (one **before** the last commit) broke checkout.

1. Undo that commit with a revert, keeping the last commit ("Add order history") as it is.
2. Push `main` to `origin`.

### hints
1. Find the bad commit with git log --oneline: it is HEAD~1, or use its hash.
2. Revert it (Git writes the message for you), then push main to origin.

## step reflog
title: Recover a lost commit with reflog
kind: code
lang: shell
check: script
minutes: 5

### concept
Git rarely loses a commit. Every time HEAD moves (commit, reset, switch, rebase, merge), Git writes a line in the **reflog**: `git reflog` lists them, newest first:

```text
9c1e2ab HEAD@{0}: reset: moving to HEAD~1
4f7d3a0 HEAD@{1}: commit: Add payment retry
9c1e2ab HEAD@{2}: commit: Add checkout page
```

`HEAD@{1}` means "where HEAD was one move ago". So after a bad `reset --hard`, the "lost" commit is still there, and you can point a branch at it: `git branch rescue HEAD@{1}`, or `git reset --hard HEAD@{1}` to undo the reset.

The reflog is **local** (not pushed) and old entries expire after about 90 days, so recover soon.

### interview
The reflog records every move of HEAD on my machine, so after a bad reset, rebase or a deleted branch I find the commit there and create a branch at it or reset back to it. Reflog is local only and entries expire after about 90 days.

### task
You committed "Add payment retry", then ran `git reset --hard HEAD~1` by mistake. The commit seems gone.

Find it with `git reflog` and create a branch **`rescue/payment-retry`** that points at it. `main` can stay where it is.

### hints
1. Run git reflog and find the line of that commit.
2. git branch takes a name and a starting point: the starting point can be the hash from the reflog, or a HEAD@{n} name.
