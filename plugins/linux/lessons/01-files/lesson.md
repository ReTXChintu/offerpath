---
id: files
title: Files, paths and links
order: 1
minutes: 20
interviewWeight: 2
topics: [linux, file system, paths, hard link, symbolic link, releases]
---

## step this-lab
title: How this lab works
kind: read
minutes: 4

### concept
You are about to get a Linux server of your own. It is called `web-1`, it runs Debian 12, and you log in as the user `dev`.

**What is real.** The commands, the kernel, bash, systemd, nginx and sshd are the real programs from Debian. They run on a small PC that is **emulated in WebAssembly inside this app**. Error messages and odd cases are the real ones, because nothing is imitated. Nothing you type can reach your own computer: you may try `rm -rf` or `kill -9` without fear.

**How a step works.** You write lines in the editor. Check types them into the terminal of `web-1`, one after the other, and shows you the whole session. Then it looks at the **result**: files, permissions, processes, services. Any command that gets there is right.

- Every check starts with a **fresh machine**, always on Friday 6 November 2026 at 09:15. So keep your earlier lines in the editor: nothing is left from the last check.
- Just look around! Put `ls -la`, `ps aux` or `systemctl status nginx` in the editor, press Check, and read the output. That is how you would find the answer on a real server too.
- Waiting costs nothing. When the machine sleeps, its clock jumps, so `sleep 60` is over at once.

**What is different from your servers.**

- The app on port 3000, `shop-api`, is a small Perl program that stands in for your Node app: Node would be slow in the emulator. From outside it is the same: a process, a port, signals, logs.
- The other machines of the network, `db-1` and `backup-1`, are containers on this one, so `ps` shows some of their processes too. There is **no internet**, so there is no `apt install`.
- The machine is slow (think of a PC from 1999), has 256 MB of memory and **one** CPU, and no graphical tools. There is no editor like vim: you write files with redirects, or the editor of the step is the file itself.
- Your server at work may be Ubuntu (nearly the same) or Alpine in a container. Alpine has **BusyBox** tools and no bash by default, with fewer options than the GNU tools here.

Be honest in an interview: this is practice, not years of running servers. "I can find my way on a Linux server, and I've practised the usual failures" is a true and good sentence.

### interview
I'm comfortable on a Debian or Ubuntu server: I read logs, check services with systemctl and journalctl, look at ports with ss and at disk and memory with df, du and free. When I don't know an option I check `--help` or the man page instead of guessing, above all before anything that deletes.

## step tidy-up
title: Move files where they belong
kind: code
lang: shell
check: script
minutes: 6

### concept
Everything in Linux hangs under one root, `/`. There are no drive letters: another disk is **mounted** on a folder. The folders you need most:

| Folder | What is in it |
|---|---|
| `/etc` | configuration, as text files |
| `/var` | data that changes: `/var/log`, `/var/lib` |
| `/home/dev`, short `~` | your own files |
| `/usr/bin` | programs |
| `/srv`, `/opt` | often your own apps |
| `/tmp` | temporary files, often gone after a restart |
| `/proc` | not on a disk: the kernel shows processes as files |

An **absolute** path starts with `/` and means the same everywhere. A **relative** path starts where you are (`pwd`). `.` is here, `..` is one up. Scripts and cron jobs should use absolute paths, because you can't be sure where they start.

- `mkdir -p a/b/c` makes all the folders in between, and is fine if they exist.
- `cp -r` copies a folder, `mv` moves or renames.
- Names that start with a dot are **hidden**: `ls` needs `-a` to show them, and the pattern `*` **doesn't match them**.

### interview
Configuration is in /etc, changing data and logs in /var, and a home folder per user. In scripts I use absolute paths, because cron or systemd start them in another folder. And I remember that the star doesn't match dotfiles, which is how a `.env` gets left behind when someone moves an app.

### task
A colleague unpacked the new version in `~/incoming`. Look at what is in it, then:

1. make the folders `~/shop/releases/v2` and `~/shop/shared/logs`;
2. move **everything** from `~/incoming` into `~/shop/releases/v2` (not the folder `incoming` itself), so that `~/incoming` is empty;
3. copy the folder `~/config` with everything in it to `~/shop/shared/config`. The original stays.

### hints
1. First look with the option that also lists hidden files.
2. One command can make a folder with all its parents.
3. The star leaves out one file. Move that one by name, or move the files in a way that includes names with a dot at the start.

## step links
title: "Predict: a hard link and a symbolic link"
kind: predict
minutes: 4
answer: 1

### concept
A file name is only a **label**. The content, its permissions and its owner are in an **inode**, which has a number (`ls -i`). A folder is a list of names with inode numbers.

- A **hard link** (`ln a b`) is a second name for the **same inode**. Both names are equal. The content goes away when the last name is gone (and no process has the file open). It works only inside one file system, and not for folders.
- A **symbolic link** (`ln -s a b`) is a small file that holds a **path**. It works across disks and for folders, but when the target goes away, it **dangles**.

`rm` doesn't delete content, it removes a name. That is why the system call is called `unlink`.

### interview
A hard link is another name for the same inode, so the data lives until the last name is removed. A symbolic link just stores a path: it can cross file systems and point to folders, but it breaks when the target moves. Deploys use a symbolic link named current, so switching the version is one small change.

### task
What do the last two commands print?

```bash
echo one > report.txt
ln report.txt hard.txt
ln -s report.txt soft.txt
rm report.txt
cat hard.txt
cat soft.txt
```

### choices
1. `one`, then `one`
2. `one`, then `cat: soft.txt: No such file or directory`
3. `cat: hard.txt: No such file or directory`, then the same for `soft.txt`
4. `cat: hard.txt: No such file or directory`, then `one`

### why
`rm` took away one of two names for the inode, so `hard.txt` still leads to the content. `soft.txt` still exists too (`ls` shows it), but it holds the path `report.txt`, and nothing has that name any more. The message names the link, which confuses people: "the file is there, I can see it!" `ls -l` shows where it points.

## step switch-release
title: Switch the app to a new release
kind: code
lang: shell
check: script
minutes: 6

### concept
A common way to deploy without a container: every version has its own folder, and a symbolic link says which one is live.

```
/srv/shop/releases/2026-10-28/
/srv/shop/releases/2026-11-06/
/srv/shop/current -> releases/2026-10-28
```

The service always starts `/srv/shop/current/bin/server`. To deploy, or to go back, you change **one link** and restart.

There is a famous trap. `ln -s new current`, when `current` already exists and points to a **folder**, doesn't replace it: the new link is made **inside** that folder. You need `-f` (replace) and `-n` (treat the link as a file, don't follow it): `ln -sfn`.

Even `ln -sfn` removes the old link and then makes the new one, so for a moment there is none. Make a link with another name and rename it over the old one with `mv -T`, and the change is **atomic**: every request sees the old or the new one, never nothing.

Changing the link doesn't change a **running** process: it has its code in memory already.

### interview
I keep each release in its own folder and point a current symlink at the live one, so a rollback is switching the link back and restarting. To replace the link I use ln -sfn, because without -n it would create the link inside the old folder. If it has to be atomic I create a new link and rename it over with mv -T.

### task
The release `2026-11-06` is in `/srv/shop/releases`. Make it live:

1. point `/srv/shop/current` to it, and leave nothing extra in the old release's folder;
2. restart the service `shop-api`, so that the new version answers.

The folder belongs to the user `deploy`, but you may use `sudo`. The service is managed with `systemctl restart <name>`. To see which version answers: `curl -s http://localhost/health`.

### hints
1. Look at the link first with a long listing. You need administrator rights to change it.
2. The link exists already and points to a folder: the command that makes links needs two more options to replace it.
3. Restart the service after you changed the link, not before, and ask the health address for the version.
