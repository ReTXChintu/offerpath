---
id: text
title: Reading logs with text tools
order: 2
minutes: 30
interviewWeight: 3
topics: [linux, grep, sort, uniq, cut, awk, sed, find, xargs, logs]
---

## step count-errors
title: How many requests failed?
kind: code
lang: shell
check: script
minutes: 6

### concept
Logs are text, one event per line, and the shell has a small tool for each job.

- `less file` or `head -3 file`: look at the form first. Never start with `cat` on a big file.
- `tail -n 50 file` shows the end, `tail -f file` follows it live (`tail -F` also after the file was rotated).
- `grep PATTERN file` prints the lines that match. `-i` ignores case, `-v` inverts, `-c` counts, `-n` shows line numbers, `-C 3` shows lines around, `-r` searches a folder, `-E` switches to extended regular expressions (`a|b`, `[0-9]{3}`, `+`), `-o` prints only the match.

A line of nginx's access log:

```
203.0.113.7 - - [05/Nov/2026:00:01:09 +0000] "GET /orders HTTP/1.1" 200 5123 "-" "curl/8.9.1" 0.182
```

The fields: client, two unused ones, the time in `[ ]`, the request in quotes, the **status**, the bytes sent, the page it came from, the browser, and here at the end the **seconds** it took.

The danger is a pattern that matches more than you mean: `grep 500` also finds 500 as a number of bytes, or in a path. Give the pattern its surroundings.

### interview
I look at a few lines first to learn the format, then I filter with grep and count with -c or wc -l. I make the pattern specific, for example the closing quote before the status code, because a bare 500 would also match a response size.

### task
`~/access.log` is yesterday's log. Write into `~/errors.txt` **how many requests ended with a server error** (any status from 500 to 599). Only the number.

### hints
1. Look at the first lines. What stands directly before the status, in every line, and nowhere else?
2. A status from 500 to 599 is a five and two more digits. Grep can count the matching lines itself.

## step top-clients
title: Who sends the most requests?
kind: code
lang: shell
check: script
minutes: 6

### concept
Small tools become strong in a **pipeline**: the output of one is the input of the next. The most useful one of all answers "which values occur, and how often?":

```bash
cut -d' ' -f1 access.log | sort | uniq -c | sort -rn | head -5
```

- `cut -d' ' -f1`: split at spaces, take field 1.
- `sort`: brings equal lines together. This is needed, because **`uniq` only compares neighbours**.
- `uniq -c`: one line per value, with its count in front.
- `sort -rn`: by number, biggest first. Without `-n`, 9 comes after 10, because text is compared sign by sign.
- `head -5`: the first five.

`sort -k2,2` sorts by field 2, `-t,` sets the separator, `-h` understands sizes like 2K and 1G, and `-u` removes duplicates.

### interview
For a top list I cut the field out, then sort, uniq -c, sort -rn and head. The first sort matters, because uniq only merges neighbouring lines. That one pipeline answers most log questions: top clients, top paths, top status codes.

### task
Somebody is hammering the shop. Write the **three clients** (IP addresses) with the most requests in `~/access.log` into `~/top.txt`: one line each, the count, then the address, most requests first.

### hints
1. The address is the first field of each line.
2. Bring equal addresses together, count them, sort by the count as a number, and keep three.

## step slow-pages
title: Which pages are slow?
kind: code
lang: shell
check: script
minutes: 7

### concept
When you need arithmetic or conditions, use **awk**. It reads line by line and splits each one at spaces: `$1` is the first field, `$NF` the last, `$0` the whole line, `NR` the line number.

```bash
awk '$9 >= 500 { print $7, $9 }' access.log          # condition { action }
awk '{ sum += $10 } END { print sum }' access.log    # END runs after the last line
awk '{ n[$7]++ } END { for (p in n) print n[p], p }' access.log
```

The last one has an **array with text keys**, like an object in JavaScript: it counts per path without sorting. Variables start as 0. `-F,` changes the separator, `-v limit=2` passes a value in, and `printf "%.2f\n", x` formats.

Put the program in **single quotes**, or the shell replaces `$1` with its own (empty) argument before awk sees it.

### interview
I use awk when I need a calculation per line or per group: sums, averages, or a filter on a numeric field. Arrays with text keys give me a group-by in one line. The program goes in single quotes, so the shell leaves the dollar signs alone.

### task
For every path in `~/access.log` (field 7, with its query if it has one), work out the **average time** of its requests. Write `~/slow.txt`: one line per path, with the average in seconds with three decimals, then the path, **slowest first**. Like this:

```
0.391 /orders
0.064 /cart
```

### hints
1. You need two arrays with the path as the key: one adds up the seconds, one counts.
2. The time is the last field. Print the averages at the end, with a format for three decimals.
3. The order of an awk loop over an array is not fixed: sort afterwards, as numbers, biggest first.

## step old-logs
title: Delete old logs, and only those
kind: code
lang: shell
check: script
minutes: 6

### concept
`find` walks through a folder and everything below it, and filters by what a file **is**, not by its content:

```bash
find /var/log -type f -name '*.gz' -mtime +30 -size +10M
```

`-mtime +30` means changed **more than** 30 full days ago, `-mtime -1` within the last day. Quote the pattern, or the shell expands the star before find sees it. Always run it once **without** the action and read the list.

Then act on the files:

- `-delete` removes them. It must come **last**: `find . -delete -name '*.log'` deletes everything.
- `-exec rm {} +` runs a command with many files at a time.
- `| xargs rm` turns lines into arguments. But xargs splits at **spaces** too, so `old report.log` becomes two files. The safe pair is `find … -print0 | xargs -0 …`, which separates names with a zero byte, the one thing that can't be in a name.

`xargs -P 4` runs four at a time, which is an easy way to do things in parallel.

### interview
I use find with type, name and mtime, and I run it without the action first to see what it would hit. File names can have spaces, so I use find's own -delete or -exec, or print0 with xargs -0. And -delete has to be the last part, because find evaluates from left to right.

### task
`~/archive` is filling up. Delete all files that end in `.log` and were last changed **more than 14 days ago**, in all folders below it. Newer logs and all other files must stay.

### hints
1. List first, and compare with a long listing. Some names have a space in them.
2. Three conditions: it is a file, its name, its age in days. The part that deletes comes at the end.

## step edit-config
title: Change a setting with sed
kind: code
lang: shell
check: script
minutes: 5

### concept
`sed` edits text as it flows by. The command you need is **substitute**: `s/old/new/`.

```bash
sed 's/localhost/db-1/' app.conf        # prints the changed text
sed -i.bak 's/localhost/db-1/' app.conf # changes the file, keeps app.conf.bak
sed -n '10,20p' app.log                 # print only lines 10 to 20
sed '/^#/d' app.conf                    # delete lines that start with #
```

- `s/a/b/` changes the first match **per line**, `s/a/b/g` all of them.
- **Anchors** keep it exact: `^` is the start of the line and `$` the end. `s/PORT=.*/…/` would also hit `SUPPORT=` and `#PORT=`; `s/^PORT=.*/…/` only hits the setting.
- Any sign can be the separator, which helps with paths: `s|/old/path|/new/path|`.
- `-i` changes the file in place. On a Mac (BSD sed) it needs an argument: `sed -i '' …`, a classic reason for a script that works on the server and fails on a laptop.

### interview
For a one-line change I use sed with an anchored pattern, so it changes the setting and not a comment or a longer name that contains it. I look at the output without -i first. For structured files such as JSON or YAML I use jq or yq instead, because a regular expression doesn't understand nesting.

### task
In `~/app.env`, set `PORT` to `8080` and `LOG_LEVEL` to `warn`. **Every other line must stay exactly as it is**, comments and similar names too, and in the same order.

### hints
1. Print the file first. Which other lines contain the word PORT?
2. Say in the pattern that the name stands at the start of the line, and replace everything after the equals sign.
