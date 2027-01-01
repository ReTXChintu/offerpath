---
id: environment
title: Environment variables and cron
order: 10
minutes: 15
interviewWeight: 2
topics: [linux, environment variables, export, dotfiles, bashrc, cron, crontab, systemd timer]
---

## step who-sees-the-variable
title: "Predict: who sees the variable?"
kind: predict
minutes: 5
answer: 2

### concept
Every process has an **environment**: a list of `NAME=value` texts. A child gets a **copy** from its parent when it starts. So a change in the child never reaches the parent, and a program that runs already doesn't see your change.

| You write | Who has it |
|---|---|
| `PORT=4000` | only this shell, its children don't |
| `export PORT=4000` | this shell and everything it starts from now on |
| `PORT=4000 node app.js` | only this one command |
| `source vars.sh` or `. vars.sh` | runs the file in **this** shell, so its variables stay |
| `bash vars.sh` or `./vars.sh` | a child shell: its variables are gone when it ends |

`env` prints the environment, and `sudo tr '\0' '\n' < /proc/PID/environ` that of a running process.

Where do they come from at login? A **login shell** (SSH) reads `/etc/profile` and `~/.profile` (or `~/.bash_profile`), an **interactive** shell that isn't a login shell reads `~/.bashrc`. Most `~/.profile` files call `~/.bashrc`. A **script, cron and systemd read none of them**. That is the usual reason for "it works when I run it by hand".

`PATH` is such a variable: the folders where the shell looks for commands, from left to right. `type -a node` shows all matches.

### interview
A variable only reaches child processes when it's exported, and each child gets a copy, so a running process never sees a later change. For settings I use the systemd EnvironmentFile or the container's environment, not .bashrc, because services, cron and non-interactive shells don't read that. When a job works by hand but not in cron, PATH is the first thing I check.

### task
`show.sh` contains `echo "port: ${PORT:-none}"`. What do the three calls print?

```bash
PORT=3000
./show.sh
PORT=4000 ./show.sh
./show.sh
```

### choices
1. `3000`, `4000`, `4000`
2. `3000`, `4000`, `3000`
3. `none`, `4000`, `none`
4. `none`, `4000`, `4000`

### why
`PORT=3000` without `export` stays inside this shell, so the script doesn't see it. The form `PORT=4000 ./show.sh` puts it into the environment of that one command, and changes nothing in the shell. To give it to all later commands: `export PORT=3000`.

## step nightly-backup
title: A backup that never ran
kind: code
lang: shell
check: script
minutes: 9

### concept
**cron** starts commands at fixed times. `crontab -e` edits your own table, `crontab -l` shows it, `crontab file` installs a file as the table.

```
# minute hour day-of-month month day-of-week   command
  30     2    *            *     *             /home/dev/bin/backup
  */10   *    *            *     1-5           …every 10 minutes, Monday to Friday
  0      0    1            *     *             …on the first of each month
```

Why a job works by hand, but not in cron:

- **PATH** is only `/usr/bin:/bin`. Write the full path of every program, or set `PATH=` at the top of the table.
- It starts in your **home folder**, with `sh`, without your `.bashrc`.
- `%` means a new line in a crontab: write `\%`, as in `date +\%F`.
- Output is sent by **mail**, which no one reads and most servers don't have. So redirect both streams: `>> /home/dev/backup.log 2>&1`.
- The server's time zone counts, often UTC. With a local time zone, be careful with jobs in the hour when the clocks change: depending on the cron, they run twice or not at all.
- Cron doesn't care if the last run is still busy: use `flock -n /tmp/backup.lock command`.

The other way is a **systemd timer**: `backup.timer` with `OnCalendar=*-*-* 02:30:00` starts `backup.service`. You get the log in the journal, `Persistent=true` makes up for a missed run, and it never runs twice at the same time. In Kubernetes it is a CronJob.

### interview
Cron runs with a minimal PATH, in the home directory and without my profile, so I use absolute paths and redirect stdout and stderr to a log. If runs can overlap, I wrap the job in flock. For anything important I prefer a systemd timer, because I get logs in the journal and missed runs are made up for, and I alert when the last success is too old.

### task
`~/bin/backup` should save the database every night at **02:30**, but there has never been a backup, and no error either. By hand it works.

1. Find out why it fails in cron, and make it work. You may change the crontab; the script itself stays as it is.
2. From now on, its output **and its errors** are added to `~/backup.log`.

The check puts the clock forward to the next night and waits. Try it yourself with a job that runs every minute and a `sleep 70`.

### hints
1. Read the script and the table. Which program does the script call, and in which folder is that?
2. Cron looks in fewer folders than your terminal. A line at the top of the table can change that.
3. Write the new table into a file, then install the file.
