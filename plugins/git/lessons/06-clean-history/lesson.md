---
id: clean-history
title: Clean up commits before a PR
order: 6
minutes: 11
interviewWeight: 2
topics: [git, squash, git reset --soft, fixup, autosquash, interactive rebase]
---

## step squash
title: Squash work-in-progress commits
kind: code
lang: shell
check: script
minutes: 5

### concept
While you work you make small "wip" commits. Before the PR, you may want them as **one** clean commit. Two honest ways:

- **`git reset --soft <base>`**, then `git commit`: `reset --soft` moves the branch back to `<base>` but keeps **all** the changes staged. One commit then holds them all. Simple, and no editor needed.
- **Interactive rebase**, `git rebase -i <base>`: an editor shows the commits as a todo list, and you change `pick` to `squash` or `fixup` for the ones to fold in. It is the more flexible tool (reorder, drop, edit), but this playground has no editor, so here you use `reset --soft`.

Many teams also just use the **"Squash and merge"** button on the PR, which does the same on `main`.

Squashing rewrites commits: do it on your own branch, before others build on it.

### interview
To squash my work-in-progress commits I either run an interactive rebase and mark them squash or fixup, or I do git reset --soft to the base and commit once, since soft reset keeps all the changes staged. Many teams use squash and merge on the PR instead. I only squash my own, unshared commits.

### task
You are on `feature/search`, four messy commits ahead of `main` ("wip", "more wip", "fix typo", "tests").

Turn them into **one** commit on top of `main`, with the message `Add product search`. The files must end up exactly as they are now.

### hints
1. Find the commit the four sit on: it is main. A soft reset to it keeps every change staged.
2. Reset softly to main, then make one commit with the new message.

## step fixup
title: Fix an older commit with --fixup and --autosquash
kind: code
lang: shell
check: script
minutes: 5

### concept
You find a small bug in an **older** commit of your branch, not the last one. `--amend` can't help (it only changes the last commit). Instead:

1. make the fix and commit it with `git commit --fixup=<commit>`: Git names it `fixup! <that commit's message>`;
2. run `git rebase --autosquash <base>`: Git moves each `fixup!` commit right after its target and folds it in.

Since Git 2.44 `--autosquash` works without `-i`. (With `-i` you would see the todo list already arranged, and just save it.)

`<commit>` can be a hash from `git log --oneline`, or a relative name: `HEAD~2` is two commits before `HEAD`.

### interview
To fix an older commit on my branch I commit the fix with --fixup pointing at that commit, then rebase with --autosquash onto the base, and Git folds the fix into the right commit. It keeps each commit correct on its own, which reviewers and bisect both like. Again, only on my own branch.

### task
`feature/login` has three commits on top of `main`: "Add login form", "Add password reset", "Add remember me". The **first** one has a bug: the form in `login.html` must use `method="post"`.

1. Write `login.html` with this one line: `<form id="login" method="post"></form>`
2. Commit it as a **fixup** for "Add login form".
3. Fold it in with an autosquash rebase onto `main`.

At the end the branch has the same **three** commits, and "Add login form" itself contains the fix.

### hints
1. "Add login form" is the oldest of the three: count back from HEAD. git log --oneline shows the hashes too.
2. Commit with the fixup option pointing at that commit, then rebase onto main with the autosquash option.
