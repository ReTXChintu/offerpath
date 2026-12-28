---
id: conflicts
title: Resolving merge conflicts
order: 4
minutes: 14
interviewWeight: 3
topics: [git, merge conflict, conflict markers, git merge --abort]
---

## step read-markers
title: "Predict: reading conflict markers"
kind: predict
minutes: 3
answer: 0

### concept
A **conflict** happens when both branches changed the **same lines** (or lines right next to each other) of a file. Git can't choose, so it stops the merge and writes both versions into the file between markers:

```text
<<<<<<< HEAD
(your version: the branch you are on)
=======
(their version: the branch you are merging in)
>>>>>>> feature/rename
```

Everything else in the file is already merged. `git status` lists the conflicted files as "both modified", and `git diff` shows the conflicts.

To finish: edit each file to the result you want (often a mix of both, not just one side), **delete every marker line**, `git add` the file to mark it resolved, then `git commit` (Git has the merge message ready). Or give up with `git merge --abort`.

One trap: during a **rebase**, "ours" and "theirs" swap. `HEAD` is then the branch you are rebasing **onto**, and "theirs" is your own commit being replayed.

### interview
A conflict means both sides changed the same lines. Git marks them: between the less-than signs and the equals signs is my branch, HEAD, and below is the incoming branch. I decide the right result, often combining both, remove the markers, git add the file and commit. During a rebase ours and theirs are swapped, so I read the labels carefully.

### task
On `main` you ran `git merge feature/rename` and got:

```text
<<<<<<< HEAD
const TAX = 0.18;
=======
const TAX_RATE = 0.18;
>>>>>>> feature/rename
```

Which line is `main`'s version?

### choices
1. `const TAX = 0.18;`, the part between `<<<<<<< HEAD` and `=======`
2. `const TAX_RATE = 0.18;`, the part between `=======` and `>>>>>>>`
3. Both: Git already kept them both
4. Neither: these are only Git's suggestions

### why
`HEAD` is the branch you are on, `main`, so its version comes first. The part after `=======` comes from the branch named on the `>>>>>>>` line.

## step resolve
title: Resolve a conflict and finish the merge
kind: code
lang: shell
check: script
minutes: 6

### concept
In a terminal you would open the file in your editor. Here you write the resolved file with a **here-document**: every line after `cat > file <<'EOF'` goes into the file, until a line that is just `EOF`.

The order of the commands:

1. `git merge <branch>`: it stops with "CONFLICT (content): Merge conflict in …";
2. look at the file (`cat`, `git diff`), then write the resolved version;
3. `git add <file>`: "this file is resolved";
4. `git commit --no-edit`: makes the merge commit with Git's prepared message.

Before step 4, `git diff --staged` and `git status` should show no conflict left. A file still full of `<<<<<<<` markers can be added and committed by mistake; reviewers do find these.

### interview
To resolve a conflict I open the conflicted files, decide the correct result with both changes in mind, remove the markers, run the tests, then git add each file and commit to finish the merge. If it gets messy I abort and talk to the other author. I keep branches short-lived and merge main often to keep conflicts small.

### task
You are on `main`. Merge `feature/retries` into it. Both branches changed the timeout line of `settings.env`, so the merge stops with a conflict.

Resolve it so that `settings.env` is exactly:

```text
PORT=3000
TIMEOUT=60
RETRIES=3
LOG_LEVEL=info
```

(main's new timeout, and the feature's new `RETRIES` line.) Then finish the merge with a merge commit.

### hints
1. Start the merge, then look at the conflicted file with cat to see both versions.
2. Write the whole resolved file with cat and a here-document, ending with a line that is just EOF. Then mark it resolved with git add and finish with a commit that keeps Git's prepared message.

## step abort
title: Abort a merge that went wrong
kind: code
lang: shell
check: script
minutes: 4

### concept
`git merge --abort` stops a merge that has conflicts and puts everything back as it was before `git merge`: your branch, the index and the files. Use it when you merged the wrong branch, or when you want to talk to the other author first.

(There are matching `git rebase --abort`, `git cherry-pick --abort` and `git revert --abort`.) To see whether something is half done, read `git status`: "You have unmerged paths" or "All conflicts fixed but you are still merging".

### interview
If a merge goes wrong, git merge --abort puts the branch, the index and the files back to the state before the merge. Rebase, cherry-pick and revert have the same --abort. git status always tells me whether an operation is still in progress.

### task
Someone started merging `feature/theme` into `main` and it stopped with conflicts. But that is the wrong branch: the reviewed one is `feature/theme-v2`.

1. Cancel the merge in progress completely.
2. Merge `feature/theme-v2` into `main` instead (it merges cleanly).

### hints
1. Look at git status first: a merge is in progress.
2. The merge command has an option that cancels the merge in progress. Then run a normal merge of the right branch.
