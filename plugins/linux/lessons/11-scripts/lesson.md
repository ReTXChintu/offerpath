---
id: scripts
title: Bash scripts you can trust
order: 11
minutes: 32
interviewWeight: 3
topics: [bash, shell scripting, set -e, pipefail, trap, mktemp, arguments, shellcheck]
---

## step stop-at-the-first-error
title: Stop at the first error
kind: code
lang: shell
check: script
minutes: 7

### concept
By default bash **goes on** after an error. In a script that is dangerous: `cd /srv/old` fails, and the next line, `rm -rf *`, runs in the folder you were in before.

So begin every script with

```bash
#!/usr/bin/env bash
set -euo pipefail
```

- `-e`: stop when a command fails;
- `-u`: a variable that isn't set is an error, not an empty text;
- `-o pipefail`: a pipeline fails if **any** part fails, not only the last one.

`-e` has gaps that interviewers like to ask about. It doesn't react inside a condition: `if cmd`, `cmd || true`, `cmd && other`. It is also off inside a **function** that is called in such a condition. And `local x=$(cmd)` hides the failure, because `local` itself succeeds: declare first, then assign.

When a failure is fine, say so: `grep error log || true`. And for an optional variable: `"${DEBUG:-}"`.

A script should put its result in place as the **last** step: write to a new file, then `mv`, which is atomic on the same disk. A half-finished run then does no harm.

### interview
I start with set -euo pipefail, so the script stops at the first failure, at an unset variable and at a failure inside a pipeline. I know its gaps: it's ignored in conditions, and local with a command substitution hides the error. And I write to a temporary name and rename at the end, so a failed run never leaves a half-written file.

### task
The editor is `~/release.sh`. It builds the app and publishes it, but it goes on after every error: last week it published a broken, half-written file.

Make it stop, with an exit code other than 0, as soon as

- the folder `~/build` is missing,
- the build fails,
- or `VERSION` isn't set.

In these cases `~/public/app.gz` and `~/public/history.log` must stay **as they were**. When all goes well, it does what it does now.

### hints
1. One line near the top covers all three cases. Each of its three parts is for one of them.
2. The build is the first part of a pipeline, and by default only the last part counts.

## step arguments-and-cleanup
title: Arguments, usage and cleaning up
kind: code
lang: shell
check: script
minutes: 13

### concept
A script gets its arguments as `$1`, `$2`, …; `$#` is how many, `"$@"` all of them, `$0` the script's own name.

```bash
usage() {
  echo "usage: ${0##*/} <folder> [target]" >&2
  exit 2
}
[ $# -ge 1 ] || usage
folder=$1
target=${2:-$HOME/archive}
```

- **Messages go to stderr**, results to stdout, so others can use the output: `file=$(./archive.sh site)`.
- Exit code 2 means "you called me wrong", by convention.
- Tests: `[ -d path ]` a folder, `-f` a file, `-r` readable, `-z "$x"` empty, `-n "$x"` not empty. In bash, `[[ … ]]` is safer: no word splitting, and it knows patterns and `=~`. Numbers: `(( count > 3 ))`.

**Cleaning up, whatever happens:**

```bash
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
```

`trap … EXIT` runs when the script ends: normally, by an error, or by Ctrl+C. `mktemp` makes a name that nobody can guess or has already. Don't use `/tmp/myscript`, because two runs would meet there.

If two runs at the same time would do harm, take a lock at the start: `exec 9>/tmp/archive.lock; flock -n 9 || { echo 'already running' >&2; exit 1; }`.

### interview
My scripts check their arguments, print a usage line to stderr and exit with 2 if they are wrong. Results go to stdout and messages to stderr, so the output can be used by other commands. Temporary files come from mktemp, and a trap on EXIT removes them, also when the script fails halfway. If runs could overlap, I use flock.

### task
Write `~/archive.sh <folder> [target]`. It packs a folder:

1. without an argument, or with more than two: a line that starts with `usage:` on **stderr**, exit code **2**;
2. if the folder doesn't exist: a message on stderr, exit code **1**;
3. otherwise it makes `<target>/<name of the folder>.tar.gz`. The target is `~/archive` when it isn't given, and is created if it is missing;
4. on **stdout** it prints only the path of the new file;
5. it packs in a temporary folder first, and **no temporary file is left**, also when it fails. After a failure there is no half-written archive in the target.

Names can have spaces. `tar -czf FILE -C PARENT NAME` packs the folder NAME that is in PARENT; `basename` and `dirname` split a path.

### hints
1. Begin with the three settings for safe scripts, a usage function and the check of the number of arguments.
2. Make the temporary folder, and directly after it the trap that removes it.
3. Pack into the temporary folder, make the target, then move the finished file there. Quote every variable.

## step repair-the-script
title: Repair a dangerous script
kind: code
lang: shell
check: script
minutes: 12

### concept
**ShellCheck** reads a script and names mistakes like a linter does for JavaScript. Put it into your editor and your CI. (It isn't on this machine.) The ones it finds most:

| Code | Written | Problem |
|---|---|---|
| SC2086 | `rm $file` | not quoted: split at spaces, stars expanded |
| SC2164 | `cd "$dir"` | may fail, and the script goes on in the wrong folder: `cd … \|\| exit 1`, or `set -e` |
| SC2045 | `for f in $(ls)` | breaks at spaces: use `for f in *` |
| SC2115 | `rm -rf "$dir/$x"` | both empty means `rm -rf /`: `"${dir:?}/$x"` |
| SC2006 | `` `cmd` `` | hard to nest and quote: `$(cmd)` |
| SC2155 | `local x=$(cmd)` | hides the exit code |
| SC2181 | `if [ $? -eq 0 ]` | test the command itself: `if cmd; then` |

And one it can't find for you: `[ $x = "" ]` with an empty `x` becomes `[ = "" ]`, an error that the script then ignores. Quote it, or use a default: `"${2:-3}"`.

**Arrays** keep a list of names whole: `files=(*.log)`, `"${files[@]}"` all, `"${#files[@]}"` how many, `"${files[@]:0:3}"` the first three. A `*` gives names in alphabetical order, so dates written as year-month-day are in order of time.

When a script gets longer than about 100 lines, or needs real data structures, write it in Node or Python.

### interview
I run ShellCheck in CI. The mistakes I look for first are unquoted variables, a cd that can fail before an rm, and loops over the output of ls. For rm -rf I use the colon-question-mark form, so an empty variable stops the script. And if a script grows past a hundred lines, I move it to a real language.

### task
`~/clean-releases.sh <folder> [keep]` should delete old releases. Each release is a subfolder named after its date, such as `2026-10-28`; a name can have a space (`2026-10-28 hotfix`). `current` is a symbolic link in the same folder that points to the live one.

Repair it, so that

1. the **newest** `keep` releases stay (3 if it isn't given), and the older ones are deleted;
2. the release that `current` points to is **never** deleted, even if it is old, and neither is the link;
3. plain files in the folder stay;
4. if the folder doesn't exist, it deletes **nothing anywhere** and ends with an exit code other than 0.

### hints
1. What happens in each line when the second argument is missing, when the folder doesn't exist, and when a name has a space?
2. Collect the names of the real folders in an array, and leave links out. They are already in order of time.
3. The number to delete is the number of releases minus the number to keep. It can be less than zero.
