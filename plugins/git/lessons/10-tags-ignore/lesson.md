---
id: tags-ignore
title: Tags and .gitignore
order: 10
minutes: 11
interviewWeight: 2
topics: [git, git tag, release, semantic versioning, gitignore, git rm --cached]
---

## step tags
title: Tag a release
kind: code
lang: shell
check: script
minutes: 5

### concept
A **tag** is a fixed name for one commit, usually a release: `v2.3.0`. Unlike a branch, it never moves.

- **Annotated** tag: `git tag -a v2.3.0 -m "Release 2.3.0"`. A real Git object with its own message, author and date. Use these for releases; `git describe` and most tools look for them.
- **Lightweight** tag: `git tag deployed`. Just a name for a commit, nothing more. Fine for private bookmarks.

Add a commit at the end to tag another commit than HEAD: `git tag -a v2.3.0 -m "…" HEAD~1`. `git show v2.3.0` shows the tag and its commit; `git cat-file -t v2.3.0` says `tag` for an annotated tag and `commit` for a lightweight one.

Tags are **not** pushed with your branch: `git push origin v2.3.0` (or `--tags` / `--follow-tags`).

Version numbers usually follow **semantic versioning**, MAJOR.MINOR.PATCH: a breaking change bumps MAJOR, a new feature MINOR, a fix PATCH.

### interview
I tag releases with annotated tags, like v2.3.0 with a message, because they store who tagged, when and why, and tools such as git describe use them. Lightweight tags are just names for a commit. Tags aren't pushed by default, so I push them explicitly. Versions follow semver: major for breaking changes, minor for features, patch for fixes.

### task
1. Create an **annotated** tag `v2.3.0` with the message `Release 2.3.0` on the commit "Bump version to 2.3.0". It is **not** the last commit: it is one before it.
2. Create a **lightweight** tag `deployed` on the last commit (HEAD).

### hints
1. git tag with -a and -m makes an annotated tag; the commit to tag goes at the end of the line, for example HEAD~1.
2. A lightweight tag is just git tag and the name.

## step gitignore
title: .gitignore and a file committed by mistake
kind: code
lang: shell
check: script
minutes: 6

### concept
`.gitignore` lists files Git should **not** track: one pattern per line.

```text
.env
node_modules/
*.log
```

- `name` matches that name in any folder, `name/` only folders, `*.log` every file ending in `.log`, `/build` only at the top;
- `!keep.log` makes an exception;
- `git check-ignore -v <file>` says which line ignores a file.

The catch: `.gitignore` only affects **untracked** files. A file that is already committed stays tracked. To stop tracking it but **keep it on disk**: `git rm --cached .env`, then commit.

And if a **secret** was committed and pushed, removing it is not enough: it is still in the history. Rotate the secret (make a new key) at once.

### interview
.gitignore keeps files like .env, node_modules and logs out of Git, but it only works for untracked files. If something was already committed I run git rm --cached to untrack it while keeping it locally, and commit that. If it was a secret that got pushed, I treat it as leaked and rotate it, because it stays in the history.

### task
`.env` (with a database password) was committed by mistake. `node_modules/` and `app.log` are lying around untracked.

1. Write a `.gitignore` with three lines: `.env`, `node_modules/` and `*.log`.
2. Stop tracking `.env`, but keep the file on disk.
3. Commit both changes as `Stop tracking .env`.

At the end `git status` must be clean.

### hints
1. Write the three lines with cat and a here-document, or with three echo lines (the first with >, the next with >>).
2. git rm has an option that removes a file from the index only. Then stage .gitignore and commit.
