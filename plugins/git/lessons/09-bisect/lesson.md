---
id: bisect
title: Find the breaking commit with bisect
order: 9
minutes: 12
interviewWeight: 2
topics: [git, git bisect, debugging, regression]
---

## step bisect-by-hand
title: Bisect by hand
kind: code
lang: shell
check: script
minutes: 7

### concept
A test passed at the release `v1.0` and fails now, 50 commits later. Which commit broke it? **`git bisect`** does a binary search through the history: each answer halves the commits left, so 50 commits need only about 6 checks.

1. `git bisect start`
2. `git bisect bad`: the current commit (HEAD) is broken;
3. `git bisect good v1.0`: this one was fine. Git checks out a commit in the middle.
4. Test it (here: `npm test`), then say `git bisect good` or `git bisect bad`. Git checks out the next one. Repeat.
5. Git prints "`<hash>` is the first bad commit" with its message. After that, the name `bisect/bad` points at it.
6. `git bisect reset` ends the search and takes you back to your branch.

In this playground you write all the lines at once, but the commit hashes are the same on every run: add a line, press Check, read what Git checked out and what `npm test` said, then add the next `good` or `bad`.

`npm test` here runs the step's own test (it checks that `price.js` multiplies by 1.18). It prints ✓ or ✗ and exits with 0 or 1, like a real test run.

### interview
When something broke and I don't know where, I use git bisect: I mark a known bad and a known good commit, and Git binary-searches the history, so even hundreds of commits need only a handful of tests. When it names the first bad commit I read its diff, then reset. Small, focused commits make the culprit obvious.

### task
`main` fails `npm test`; the tag `v1.0` passed it. Use `git bisect` to find the first bad commit:

1. start, mark `main` bad and `v1.0` good;
2. at each commit Git checks out, run `npm test` and mark it `good` or `bad`;
3. when Git names the first bad commit, tag it **`first-bad`**;
4. end with `git bisect reset`.

### hints
1. Start with three bisect lines: start, bad (for where you are now) and good with the tag. Press Check and read which commit Git checked out.
2. Run npm test, then add bisect good if it passed or bisect bad if it failed, and check again. When Git names the first bad commit, tag the name bisect/bad, then reset.

## step bisect-run
title: Let bisect run the test
kind: code
lang: shell
check: script
minutes: 5

### concept
When the check is a command (a test, a script), Git can do the whole search alone: **`git bisect run <command>`** runs it at each step and marks the commit **good** when it exits with 0 and **bad** when it exits with 1 to 127 (125 means "skip this commit"). It stops when it finds the first bad commit.

`git bisect start <bad> <good>` sets both ends in one line: `git bisect start HEAD v2.0`.

Here `git bisect run npm test` works with the step's own test. In a real project it would be your test command, often a small script that tests only the broken thing.

### interview
If the bug can be checked by a command, I start the bisect with the bad and good commits and run git bisect run with a test script: Git tests each step on its own, using the exit code, 0 good, non-zero bad, 125 skip, and stops at the first bad commit. It finds a regression in a big history in a minute.

### task
`main` fails `npm test` (this time: the shipping fee in `shipping.js` must be `49`); the tag `v2.0` passed it.

1. Start a bisect with `main` as bad and `v2.0` as good, in one line.
2. Let `git bisect run npm test` find the first bad commit.
3. Tag that commit **`first-bad`**, then end with `git bisect reset`.

### hints
1. bisect start takes the bad commit first and then the good one.
2. After the run, the name bisect/bad points at the first bad commit: tag it, then reset.
