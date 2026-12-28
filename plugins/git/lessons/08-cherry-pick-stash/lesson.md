---
id: cherry-pick-stash
title: Cherry-pick and stash
order: 8
minutes: 12
interviewWeight: 2
topics: [git, cherry-pick, stash, hotfix, backport]
---

## step cherry-pick
title: Copy one fix to a release branch
kind: code
lang: shell
check: script
minutes: 5

### concept
`git cherry-pick <commit>` copies **one commit's change** onto the branch you are on, as a new commit (same message, new hash). The classic use is a **backport**: a fix landed on `main`, and the release branch needs only that fix, not the new features around it.

- `git cherry-pick A B` picks several, in that order;
- `-x` adds "(cherry picked from commit …)" to the message, so people can trace where it came from;
- a conflict works like a merge's: fix, `git add`, then `git cherry-pick --continue` (or `--abort`).

Don't use cherry-pick to move whole branches around: the same change ends up twice in history with two hashes, and later merges get confusing. Merge or rebase for that.

### interview
Cherry-pick copies a single commit onto the current branch as a new commit. I use it to backport a fix from main to a release branch without the features around it, with -x so the message says where it came from. For moving many commits I merge or rebase instead, because cherry-picked duplicates make history harder to follow.

### task
`release/1.4` must get the fix "Fix VAT rounding" from `main`, and **nothing else** from `main` (not "Add dark mode", not "Add wishlist").

Switch to `release/1.4` and cherry-pick that one commit onto it.

### hints
1. git log --oneline main shows the fix and its hash; it is also one commit before main's last one.
2. Switch to the release branch, then cherry-pick the fix by its hash or by a name like main~1.

## step stash
title: Put work aside with stash
kind: code
lang: shell
check: script
minutes: 5

### concept
You are in the middle of something and must switch branches now. Your changes aren't ready to commit, and Git refuses to switch because they would be overwritten. **`git stash`** saves them and cleans your working tree:

- `git stash push -m "profile form wip"` saves tracked changes (staged or not) with a label;
- `-u` (`--include-untracked`) also saves new files;
- `git stash list` shows what is saved;
- `git stash pop` brings the newest back and removes it from the list; `git stash apply` brings it back but keeps it.

A stash is local and easy to forget. For anything longer than a quick interruption, a work-in-progress commit on your branch is safer.

### interview
git stash saves my uncommitted changes and cleans the working tree, so I can switch branches for an urgent fix, then stash pop brings them back. I add -u when there are new files, and I name stashes with -m. For longer interruptions I prefer a WIP commit on my branch, because stashes are easy to forget.

### task
You are on `feature/profile` with **uncommitted** changes to `profile.js`. An urgent fix is needed on `main`: `README.md` says "Instal" instead of "Install".

1. Save your work in a stash.
2. Switch to `main`, write `README.md` with this one line: `Install the app with npm install`, and commit it as `Fix typo in README`.
3. Go back to `feature/profile` and get your work back. The stash list must end empty.

### hints
1. Try switching first: Git refuses and says why. Stash, then switch.
2. After the fix commit, switch back to your branch and pop the stash: pop also removes it from the list.
