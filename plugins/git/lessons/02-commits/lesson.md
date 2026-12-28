---
id: commits
title: Good commit messages and amend
order: 2
minutes: 11
interviewWeight: 2
topics: [git, commit message, conventional commits, git commit --amend]
---

## step good-message
title: "Predict: which message is good?"
kind: predict
minutes: 3
answer: 1

### concept
A commit message is for the person who reads the history in a year, often you. The common rules:

- a short **subject line** (about 50 characters, at most 72), in the **imperative**: "Fix", "Add", "Remove", as if completing "This commit will…";
- a capital letter and no full stop at the end of the subject;
- a **blank line**, then a **body** when the change needs it: **why** you made it, not a list of files (the diff already shows what changed);
- **one logical change** per commit, so the subject can say it in one line.

Many teams use **Conventional Commits**: `fix: …`, `feat: …`, `docs: …`, `refactor: …`, `chore: …`. Tools read them to build changelogs and pick the next version number. Follow what your team uses.

### interview
I write the subject in the imperative, short and specific, like "Fix total when the discount is 100 percent", and a body that explains why when it isn't obvious. One logical change per commit. If the team uses Conventional Commits I prefix fix or feat, which also drives the changelog and versioning.

### task
Which commit message follows good practice best?

### choices
1. `fixed stuff`
2. `Fix total when the cart has a 100% discount` (then a blank line and a body: "The total went negative because the shipping fee was taken off twice.")
3. `WIP`
4. `Updated cart.js, cart.test.js and utils.js`

### why
It says what the change does, in the imperative, in one specific line, and the body explains why. "fixed stuff" and "WIP" say nothing, and a list of files repeats what the diff already shows.

## step amend-message
title: Fix the last commit's message
kind: code
lang: shell
check: script
minutes: 4

### concept
`git commit --amend` **replaces** the last commit with a new one: the same parent, the index as it is now, and a new message if you give one with `-m`. With `--no-edit` it keeps the old message.

Because it makes a **new** commit (a new hash), amend only commits that you have **not pushed** yet. If others already have the old commit, amending and force pushing rewrites history under them.

### interview
git commit --amend replaces the last commit: I use it to fix the message or add a forgotten file before I push. It creates a new commit with a new hash, so I don't amend commits that are already shared; for those I make a new commit instead.

### task
Your last commit (not pushed yet) has the message `fix stuff`. Change its message to:

`Fix rounding in invoice total`

Don't add a new commit: the history must stay two commits long.

### hints
1. You want to replace the last commit, not add one on top of it.
2. The commit command has an option for exactly this; give the new message with -m as usual.

## step amend-file
title: Add a forgotten file to the last commit
kind: code
lang: shell
check: script
minutes: 4

### concept
Forgot a file in your last commit? Stage it, then amend with `--no-edit`: the commit is replaced by one that also has the file, with the same message.

Before you amend, check that the last commit is really the one you want to change (`git log --oneline -1`) and that it is not pushed.

### interview
When I forget a file I stage it and run commit --amend --no-edit, so the commit is complete and the history has no "add missing file" commit. Only for commits I haven't pushed.

### task
Your last commit, `Add login form`, has `login.html` but you forgot `login.css` (it is still untracked).

Put `login.css` into that same commit and **keep its message**. The history must stay two commits long and the working tree clean.

### hints
1. First stage the forgotten file, as for any commit.
2. Then replace the last commit, keeping its message: the amend option has a flag that skips the message editor.
