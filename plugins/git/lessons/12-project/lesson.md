---
id: project
title: "Mini project: rescue the release branch"
order: 12
minutes: 20
interviewWeight: 2
topics: [git, release branch, hotfix, git revert, cherry-pick, reflog, tags]
project: true
---

## concept
Release 2.4 of the shop goes out today, from the branch `release/2.4`. The team pushes to a shared remote, `origin`. This morning three things went wrong, and you are the one who fixes them, with the commands you practised:

1. a half-finished feature was **merged** into the release branch and **pushed**;
2. the hotfix for a crash is on `main` only, and the version bump commit was **lost** by a bad reset;
3. the release must be **tagged** and **pushed**.

Each step starts from the state the previous one should have left.

## interview
On a release branch I never rewrite pushed history: I revert a bad merge with revert -m 1, bring single fixes over from main with cherry-pick -x, recover lost local commits from the reflog, and tag the release with an annotated tag that I push explicitly. I check git log --graph and git status before every push.

## step revert-merge
title: Undo a merge that was pushed
kind: code
lang: shell
check: script
minutes: 7

### concept
Reverting a **merge commit** needs one more piece of information: which parent is the "main line" to go back to. `git revert -m 1 <merge>` keeps the **first parent** (the branch that was merged into, here `release/2.4`) and undoes everything the merge brought in from the second parent.

Two things to know:

- it is a normal new commit, so it is safe on a pushed branch;
- Git now treats the feature's commits as already merged. If the feature is finished later, merging it again brings nothing; you first **revert the revert**.

### interview
To undo a pushed merge I use git revert -m 1 on the merge commit: parent one is the branch I'm on, so the revert removes everything the merge brought in, without rewriting history. Because Git still sees those commits as merged, when the feature is ready I revert the revert instead of merging again.

### task
You are on `release/2.4`. Its last commit merged `feature/beta-checkout`, which is not ready, and it is already on `origin`.

1. Undo that whole merge with a revert, keeping `release/2.4`'s own side.
2. Push `release/2.4` to `origin`.

### hints
1. The merge is the last commit. A merge has two parents, so revert needs the option that names the main line: parent 1.
2. After the revert commit, push release/2.4 to origin.

## step bring-fix
title: Recover the version bump and backport the hotfix
kind: code
lang: shell
check: script
minutes: 7

### concept
Two of the tools at once:

- **reflog** finds the commit a bad `git reset --hard` dropped: `HEAD@{1}` is where HEAD was before its last move, and `git reset --hard HEAD@{1}` undoes that reset;
- **cherry-pick -x** copies one fix from `main` and writes where it came from into the message.

Order matters: get your own lost commit back first, then put the fix on top.

### interview
If I lose a local commit with a hard reset, the reflog still has it, and resetting back to HEAD@{1} undoes the reset. Then I backport only the fix from main with cherry-pick -x, so the release gets nothing else from main and the message records the original commit.

### task
On `release/2.4` you committed "Bump version to 2.4.1", then ran `git reset --hard HEAD~1` by mistake (not pushed). Also, the fix "Fix crash on empty cart" is the last commit on `main`, and the release needs it, but not the other new commits on `main`.

1. Bring "Bump version to 2.4.1" back onto `release/2.4`.
2. Cherry-pick "Fix crash on empty cart" onto it, with `-x`.

The release branch must end: … → "Bump version to 2.4.1" → "Fix crash on empty cart".

### hints
1. git reflog shows the bump commit one move back. Reset the branch hard to that entry.
2. The fix is the tip of main, so main itself names it for cherry-pick. Add -x.

## step ship-it
title: Tag and push the release
kind: code
lang: shell
check: script
minutes: 5

### concept
The last step of a release: an **annotated** tag on the exact commit that ships, and both the branch and the tag on the remote. Tags are not pushed with branches, so push the tag by name (`git push origin v2.4.1`) or with `--follow-tags`, which pushes the annotated tags of the commits you push.

`git ls-remote origin` (or `git log --oneline --decorate origin/release/2.4` after a fetch) shows what the remote has.

### interview
I tag the exact commit that ships with an annotated tag, then push both the branch and the tag, because a plain push doesn't send tags. Then I check the remote has both before the deploy picks the tag up.

### task
`release/2.4` has two commits that `origin` doesn't have yet.

1. Create an annotated tag `v2.4.1` with the message `Release 2.4.1` on the last commit of `release/2.4`.
2. Push `release/2.4` **and** the tag to `origin`.

### hints
1. Tag with -a and -m while you are on release/2.4.
2. One push for the branch and one for the tag, or one push of the branch with the option that follows annotated tags.
