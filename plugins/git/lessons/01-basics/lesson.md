---
id: basics
title: Commits and the three areas
order: 1
minutes: 14
interviewWeight: 3
topics: [git, commit, staging area, index, git add, git status]
---

## step three-areas
title: Working tree, index and HEAD
kind: read
minutes: 3

### concept
Git keeps your project in **three areas**:

- the **working tree**: the files you see and edit;
- the **index** (also called the **staging area**): what will go into the **next** commit;
- **HEAD**: the last commit of the branch you are on.

`git add file` copies the file as it is now into the index. `git commit` saves the whole index as a new commit and moves your branch to it. So you choose what goes into a commit: edit five files, add two, and only those two are committed.

A **commit** is a **snapshot** of the whole project (not a list of changes), plus its parent commit, the author, a date and a message. Its id (the hash, like `3f2a9c1`) is computed from all of that. Change anything, even the message, and you get a different commit with a different hash.

The commands that compare the areas:

| Command | Compares |
|---|---|
| `git status` | all three, in short |
| `git diff` | working tree with the index (not staged yet) |
| `git diff --staged` | the index with HEAD (what the next commit adds) |
| `git restore file` | throws away working tree changes of a file |
| `git restore --staged file` | takes a file out of the index (unstages it); the file on disk stays |

In this plugin you type real git commands, one per line, and they run on a real repository made for each step. The output panel shows each command with its output, and the repository before and after.

### interview
Git has three areas: the working tree with my files, the index or staging area with what goes into the next commit, and HEAD, the last commit of my branch. git add moves changes into the index and git commit saves the index as a snapshot. Staging lets me make small, focused commits even when I changed many files.

## step first-commits
title: Two focused commits
kind: code
lang: shell
check: script
minutes: 4

### concept
`git add <path>` stages one file (or a folder). `git add .` stages everything in the current folder, which is quick but easy to get wrong: it also stages files you never meant to share.

`git commit -m "Message"` makes the commit. Each commit should be **one logical change**, so it is easy to review, to revert and to find later.

`git log --oneline` lists the commits, newest first. `git show --stat HEAD` shows which files the last commit changed.

### interview
I stage files one by one, or by folder, so each commit is one logical change. I check git status before committing, so private notes, logs or secrets don't slip in. Small commits are easier to review, revert and search later.

### task
The repository has no commits yet. It has three files: `src/app.js`, `README.md` and `notes-to-self.txt` (your private notes).

Make **two commits**:

1. `Add app entry point`, with **only** `src/app.js`;
2. `Add README`, with **only** `README.md`.

Leave `notes-to-self.txt` untracked: never commit it.

### hints
1. Stage one file, commit it, then stage the next one and commit again.
2. git add takes the path of the file, including its folder. The commit message goes after -m, in quotes.

## step unstage
title: Unstage a file you added by mistake
kind: code
lang: shell
check: script
minutes: 4

### concept
`git add .` staged too much? Take a file out of the index with `git restore --staged <file>`. The file stays on disk with your changes; it is only removed from the next commit. (Older tutorials use `git reset <file>`, which does the same.)

Don't confuse it with `git restore <file>` **without** `--staged`: that throws away your changes in the working tree, and they can't be brought back.

### interview
If I staged something by mistake I run git restore with --staged: the file leaves the index but my changes stay on disk. Plain git restore discards working tree changes for good, so I use it carefully. I check git status or git diff --staged before every commit.

### task
You fixed a bug in `src/price.js` and ran `git add .`. That also staged `debug.log`, which must not be committed.

- Take `debug.log` out of the index, but **keep the file** on disk.
- Then commit the fix with the message `Fix rounding of prices`.

### hints
1. Run git status first: it even tells you how to unstage a file.
2. The restore command has an option that works on the index instead of the working tree. After that, commit what is still staged.

## step short-status
title: "Predict: git status --short"
kind: predict
minutes: 2
answer: 2

### concept
`git status --short` (or `-s`) shows two columns before each file name:

- the **left** column: the index compared with HEAD (staged);
- the **right** column: the working tree compared with the index (not staged).

`M` means modified, `A` added, `D` deleted, `??` untracked. A space means "no change there".

### interview
In git status --short the left column is what is staged and the right column is what is changed but not staged. MM means I staged a change and then edited the file again, so the commit would take the staged version only.

### task
`app.js` is tracked and unchanged. You edit it, run `git add app.js`, then edit it **again**. What does `git status --short` show?

### choices
1. `M  app.js`
2. ` M app.js`
3. `MM app.js`
4. `A  app.js`

### why
The first edit is staged (left `M`), and the second edit is only in the working tree (right `M`). A commit now would take only the first edit; run `git add` again to stage the second.
