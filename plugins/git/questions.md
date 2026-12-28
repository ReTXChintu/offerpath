# Git interview questions

Short model answers. Say them in your own words. Each one is something you practised in the lessons.

### 1. What are the working tree, the index and HEAD?
The working tree is the files I edit. The index, or staging area, holds what goes into the next commit: `git add` copies changes there. HEAD points to the current branch, whose last commit is what I compare against. `git diff` shows working tree against index, and `git diff --staged` shows index against HEAD.

### 2. What is a commit in Git?
A snapshot of the whole project, not a list of changes, plus the parent commit or commits, the author, the committer, dates and a message. Its hash is computed from all of that, so changing anything, even the message, makes a different commit.

### 3. What makes a good commit message?
A short subject in the imperative, like "Fix total when the discount is 100 percent", about 50 characters, then a blank line and a body that explains why when it isn't obvious. One logical change per commit. Many teams use Conventional Commits, such as `fix:` and `feat:`, which also drive changelogs and versions.

### 4. What is a branch, and what is HEAD?
A branch is a lightweight, movable pointer to a commit; creating one copies nothing. HEAD says which branch I'm on, so new commits move that branch forward. If HEAD points straight at a commit instead of a branch, I'm in detached HEAD, and new commits there belong to no branch until I create one.

### 5. Fast-forward merge vs merge commit?
If my branch hasn't moved since the other branch started, Git only moves my branch pointer forward: a fast-forward, no new commit. If both moved, Git does a three-way merge and makes a merge commit with two parents. `--ff-only` refuses anything but a fast-forward, and `--no-ff` always makes a merge commit to keep the feature grouped.

### 6. Merge vs rebase?
Merge combines branches and keeps history as it happened, adding a merge commit, without changing existing commits. Rebase replays my commits on top of another branch, giving a straight history, but the replayed commits get new hashes. I rebase my own feature branch to update it, and merge into shared branches.

### 7. What is the golden rule of rebasing?
Never rebase commits that others already have, such as `main` or a shared release branch. They still have the old commits, so their next pull brings duplicates and conflicts. If I rebase my own branch that I already pushed for a PR, I push with `--force-with-lease`.

### 8. Why --force-with-lease instead of --force?
`--force` overwrites the remote branch no matter what, so it can delete a teammate's commits. `--force-with-lease` only overwrites it if it is still where I last saw it; if someone pushed in between, it refuses, and I fetch and look first.

### 9. How do you resolve a merge conflict?
I open each conflicted file, read both sides between the markers (HEAD is my branch, the other side is the incoming one), write the correct result, often combining both, and delete the markers. Then I run the tests, `git add` each file and commit to finish the merge. If it gets messy, `git merge --abort` puts everything back. During a rebase, ours and theirs are swapped.

### 10. How do you avoid painful conflicts?
Short-lived branches, small pull requests, and pulling or rebasing on `main` often. Formatting the whole codebase with one tool also avoids conflicts on whitespace, and talking to the teammate who works in the same files helps most.

### 11. Explain reset --soft, --mixed and --hard.
All three move the branch back to the given commit. Soft keeps the undone changes staged, mixed (the default) keeps them in the working tree but unstaged, and hard throws them away from the files too. Reset rewrites history, so I only use it on commits I haven't pushed.

### 12. reset vs revert?
Reset moves the branch back, removing commits from it, which rewrites history: fine for local commits only. Revert adds a new commit that undoes an earlier one, so history only grows and it is safe on shared branches. To revert a merge commit I add `-m 1` to keep the first parent's side.

### 13. How do you get back a commit you lost with reset --hard, or a deleted branch?
With `git reflog`, which records every move of HEAD on my machine. I find the commit there and create a branch at it, or reset back to it with something like `HEAD@{1}`. The reflog is local only and entries expire after about 90 days, so I recover soon.

### 14. What does git commit --amend do, and when not to use it?
It replaces the last commit with a new one: to fix its message, or to add a forgotten file with `--no-edit`. The new commit has a new hash, so I don't amend commits that are already pushed and shared; I add a new commit instead.

### 15. How do you squash commits before opening a PR?
With an interactive rebase, marking commits as squash or fixup, or with `git reset --soft <base>` and one new commit. To fold a fix into an older commit, I commit it with `--fixup=<commit>` and run `git rebase --autosquash <base>`. Many teams just use "Squash and merge" on the PR. Only on my own, unshared commits.

### 16. What is cherry-pick for?
It copies one commit's change onto the current branch as a new commit. I use it to backport a fix from `main` to a release branch without the features around it, with `-x` so the message records the original commit. For moving many commits I merge or rebase instead, because duplicates make history confusing.

### 17. What is git stash, and what are its pitfalls?
It saves uncommitted changes and cleans the working tree, so I can switch branches for an urgent fix, then `git stash pop` brings them back. It skips new untracked files unless I add `-u`, and stashes are easy to forget, so for longer breaks I prefer a work-in-progress commit on my branch.

### 18. How does git bisect work?
It binary-searches history for the commit that introduced a bug: I mark a bad commit and a good one, and at each commit Git checks out I test and mark it good or bad, so a few hundred commits need only about eight checks. With `git bisect run <script>` Git tests each step by the exit code (0 good, non-zero bad, 125 skip). `git bisect reset` ends it.

### 19. Annotated vs lightweight tags?
An annotated tag (`git tag -a v1.2.0 -m "…"`) is a real object with a message, the tagger and a date, used for releases and by `git describe`. A lightweight tag is just a name for a commit. Tags aren't pushed by default, so I push them by name or with `--follow-tags`. Versions follow semver: major, minor, patch.

### 20. A file is in .gitignore but Git still tracks it. Why, and what do you do?
.gitignore only affects untracked files. If the file was committed earlier it stays tracked, so I run `git rm --cached <file>` to untrack it while keeping it on disk, and commit. If it was a secret that was pushed, it is still in the history: I rotate the secret immediately.

### 21. What makes a good pull request, and how do you review?
Small and focused, up to date with `main`, CI green, and a description with what and why, how to test it and the risks, with screenshots for UI. I review my own diff first and answer every comment, pushing follow-up commits during the review. As a reviewer I comment on the code and not the person, explain why, ask questions and mark nits as optional.

### 22. git fetch vs git pull?
`git fetch` downloads the remote's new commits and updates the remote-tracking branches like `origin/main`, without touching my branches or files. `git pull` is fetch plus a merge (or a rebase, with `--rebase` or `pull.rebase`) into my current branch. I often fetch first to see what changed.
