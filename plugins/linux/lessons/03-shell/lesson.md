---
id: shell
title: Pipes, redirection, exit codes and quoting
order: 3
minutes: 22
interviewWeight: 3
topics: [bash, pipe, redirection, stderr, exit code, quoting, globbing]
---

## step redirect-order
title: "Predict: where does the error go?"
kind: predict
minutes: 4
answer: 2

### concept
Every process starts with three open **streams**, and each has a number:

| Number | Name | Where it goes by default |
|---|---|---|
| 0 | stdin | from the keyboard |
| 1 | stdout | the screen: the **result** |
| 2 | stderr | the screen too: **messages** and errors |

- `cmd > file` sends stdout to a file (emptied first), `>>` appends.
- `cmd 2> file` sends stderr.
- `cmd 2>&1` sends stderr to **where stdout goes at this moment**. It is a copy, not a link.
- `cmd < file` reads stdin from a file. `a | b` connects stdout of a with stdin of b; stderr is not in the pipe.
- `/dev/null` throws everything away.

The shell sets redirects up **from left to right**, before the command starts. So the order matters.

### interview
Stdout is for results and stderr for messages, so a pipeline isn't polluted by errors. Redirects are set up from left to right, and 2>&1 copies the place stdout points to at that moment. That's why I write "> file 2>&1": the other way round, the errors still go to the terminal.

### task
`/etc/hostname` exists and `/nope` doesn't. You run:

```bash
ls /etc/hostname /nope 2>&1 > out.txt
```

What do you see on the screen, and what is in `out.txt`?

### choices
1. Nothing on the screen; both lines are in `out.txt`
2. Both lines on the screen; `out.txt` is empty
3. The error on the screen; `/etc/hostname` in `out.txt`
4. `/etc/hostname` on the screen; the error in `out.txt`

### why
First `2>&1`: stderr now goes where stdout goes, which is still the **screen**. Then `> out.txt` moves only stdout to the file. Stderr keeps its copy of the old place. For both in the file, write `> out.txt 2>&1` (or in bash `&> out.txt`). You will meet this in cron lines, where a wrong order means the errors never reach your log.

## step two-streams
title: Results, messages and the exit code
kind: code
lang: shell
check: script
minutes: 6

### concept
A command also ends with a number, its **exit code**: 0 means success, 1 to 255 mean some kind of failure. It is in `$?` right after the command, and only until the next one.

- `a && b` runs b only if a succeeded; `a || b` only if it failed; `a ; b` in any case.
- `if cmd; then …` tests the exit code: `if grep -q error app.log; then …`.
- Well-known codes: **127** command not found, **126** found but not executable, **130** ended by Ctrl+C (128 + signal 2), **137** killed by signal 9 (128 + 9, for example by the out-of-memory killer), **143** ended by SIGTERM (128 + 15).
- grep has its own: 0 found, **1 nothing found**, 2 a real error.

The exit code of a pipeline is the one of its **last** command, so `npm test | tee log` succeeds even when the tests fail. `set -o pipefail` changes that; you will use it in the lesson on scripts.

CI, systemd, Docker and Kubernetes look at nothing but this number.

### interview
The exit code is how a program tells others whether it worked: zero is success. CI and systemd only look at that. 137 tells me the process was killed with signal 9, often for memory, and 143 that it got a SIGTERM. In a pipeline only the last command counts, unless pipefail is set.

### task
The program `~/check-stock` prints the stock as CSV, writes warnings about low stock as messages, and tells by its exit code how bad it is. Run it so that afterwards

1. `~/stock.csv` has **only** the CSV;
2. `~/warnings.txt` has **only** the messages;
3. `~/code.txt` has the exit code.

### hints
1. Run it without redirects first. Which lines belong to which stream?
2. Each stream can go to a file of its own in the same command.
3. Any command in between replaces the exit code, so save it directly after.

## step word-splitting
title: "Predict: why does rm miss the file?"
kind: predict
minutes: 4
answer: 1

### concept
Before bash runs a line, it changes it, in this order: variables (`$x`) and command output (`$(…)`) are filled in; then the results are **split into words** at spaces, tabs and newlines; then patterns like `*.log` are replaced by the matching file names (**globbing**).

Splitting and globbing happen to **unquoted** variables only. So:

| You write | What the command gets |
|---|---|
| `$file` | the value, split into words, stars expanded |
| `"$file"` | exactly the value, as one argument |
| `'$file'` | the five characters `$file` |

The rule: put **double quotes around every variable**. Single quotes are for text that the shell must leave alone, such as an awk program.

`"$@"` is all arguments of a script, each one still whole. And when a pattern matches nothing, bash passes the pattern itself on: `ls *.log` says `cannot access '*.log'`.

### interview
An unquoted variable is split at spaces and its stars are expanded, so a file name with a space becomes two arguments. I quote every variable, and use single quotes when the shell shouldn't touch the text. It's the most common bug in shell scripts, and with rm it's a dangerous one.

### task
In the folder are three files: `report.txt`, `old` and `old report.txt`. What is left after this?

```bash
file="old report.txt"
rm $file
ls
```

### choices
1. `old` and `report.txt`
2. `old report.txt`
3. All three: rm stops with an error
4. Nothing

### why
Without quotes, `rm` gets **two** arguments: `old` and `report.txt`. Both exist, so both are deleted without any message, and the one you meant is still there. `rm "$file"` does what it looks like. Worse: with an empty variable, `rm -rf $dir/*` becomes `rm -rf /*`. In scripts, write `"${dir:?}"`, which stops with an error when the variable is empty.

## step names-with-spaces
title: Rename many files safely
kind: code
lang: shell
check: script
minutes: 7

### concept
A loop over files needs no `ls`:

```bash
for f in ~/photos/*.JPG; do
  echo "$f"
done
```

The pattern gives whole names, spaces and all. `for f in $(ls)` breaks them, because the output of a command is split into words.

Bash can cut a value without an extra program:

| Write | Get, if `f=/tmp/a b.tar.gz` |
|---|---|
| `"${f##*/}"` | `a b.tar.gz` (the longest match of `*/` cut from the front) |
| `"${f%.gz}"` | `/tmp/a b.tar` (cut from the end) |
| `"${f%%.*}"` | `/tmp/a b` (the longest match from the end) |
| `"${f/a/x}"` | the first `a` replaced (here in `/tmp`) |
| `"${f:-none}"` | the value, or `none` if it is empty |

Read a file line by line with `while IFS= read -r line; do …; done < list.txt`: this keeps leading spaces and backslashes.

When a name can start with a dash, put `--` before it: `mv -- "$f" "$new"`. It means "no more options".

### interview
I loop over a glob, not over the output of ls, and quote the variable, so names with spaces stay whole. For changing an extension I use parameter expansion such as percent-dot-JPG, which needs no extra process. And I put a double dash before names I don't control, in case one starts with a minus.

### task
In `~/photos` some names end in `.JPG`, some have spaces, and one even starts with a dash. Rename every `.JPG` file to `.jpg` and change nothing else: same folder, same content, and files with other endings stay as they are.

### hints
1. Let a pattern give you the names, and quote the variable everywhere.
2. Cut the old ending off the value and add the new one.
3. A name that starts with a dash looks like an option. Either end the options first, or give a path that doesn't start with a dash.
