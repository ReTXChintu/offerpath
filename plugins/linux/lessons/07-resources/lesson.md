---
id: resources
title: Memory, CPU and disk
order: 7
minutes: 24
interviewWeight: 3
topics: [linux, memory, load average, disk full, du, df, lsof, inodes]
---

## step free-and-load
title: "Predict: is this server in trouble?"
kind: predict
minutes: 5
answer: 2

### concept
**Memory.** Linux uses memory that nobody needs for the **page cache**: copies of files, which make reading fast. It gives it back at once when a program asks. So `free` is nearly always small, and that is good. Read **available** in `free -h`: what programs can still get. Trouble looks like a small `available`, or `si` and `so` (swapping) in `vmstat 1` that don't stay at 0.

**CPU.** `uptime` and `top` show the **load average** over 1, 5 and 15 minutes: how many processes ran or wanted to run, on average. Compare it with the number of CPUs (`nproc`): load 4 on 4 CPUs is full, on 16 it is nothing. Three numbers show the direction: 8, 4, 2 is getting worse.

On Linux, processes that **wait for the disk** (state `D`) count too. So a high load with an **idle CPU** means slow storage or a hanging network drive, not too little CPU. In `top`, look at the `%Cpu` line: `us` your programs, `sy` the kernel, `wa` waiting for the disk, `st` time that the cloud host took away.

Node runs your JavaScript on **one** thread: on 4 CPUs, a process at 100% in `top` is at its limit, though the machine is 75% idle.

### interview
Free memory near zero is normal, because Linux uses it as page cache; I look at the available column. Load average counts processes that run, wait for a CPU or wait for the disk, so I compare it with the number of cores and then look at the CPU line in top. High load with an idle CPU and high iowait points to the disk.

### task
A server with **4 CPUs** answers slowly. You see:

```
$ uptime
 14:02:11 up 31 days,  load average: 11.80, 11.52, 9.97
$ free -m
               total        used        free      shared  buff/cache   available
Mem:            7940        2210         190          40        5540        5400
$ top -bn1 | head -3 | tail -1
%Cpu(s):  4.1 us,  2.0 sy,  0.0 ni,  8.6 id, 85.1 wa,  0.0 hi,  0.2 si,  0.0 st
```

What is the best next step?

### choices
1. Add memory: only 190 MB of 8 GB are free
2. Add CPUs: the load is three times as high as the number of CPUs
3. Look at the disk: what reads or writes so much, and is the storage healthy
4. Nothing is wrong: the CPU is only used for 6%

### why
85% of the time the CPU waits for the disk (`wa`), and the waiting processes make the load high. More CPUs would wait as well. Memory is fine: 5.4 GB are available, the cache only makes `free` look small. Next: `iostat -x 1` (package sysstat) for the disk, `ps -eo stat,pid,cmd | grep '^D'` for who waits. Typical causes: a backup, a query without an index, a cloud disk that used up its burst credit.

## step disk-full
title: No space left on device
kind: code
lang: shell
check: script
minutes: 7

### concept
A full disk breaks things in strange ways: the database stops, logins hang, files are saved with 0 bytes, logs stop in the middle of a line. So `df -h` belongs to the first things you check.

Then find the big thing, level by level:

```bash
sudo du -xh --max-depth=1 / | sort -h | tail
sudo du -xh --max-depth=1 /var | sort -h | tail
sudo find / -xdev -type f -size +50M
```

`-x` stays on this disk, `sort -h` understands `900M` and `1.2G`.

The usual suspects: `/var/log` without rotation, old releases, Docker images and volumes (`docker system df`), package caches, core dumps, `/tmp`.

**Before you delete**: what is it, and who uses it? A backup or a database file is big too. If a program still writes to a log, **empty** the file instead of deleting it: `sudo truncate -s 0 app.log`. And afterwards fix the cause: log rotation, an alert at 80%.

### interview
I check df to see which disk is full, then go down with du, sorted by size, or use find for big files. I don't delete what I can't explain. A log that is still being written I truncate instead of removing it, because the process keeps the deleted file open. After that comes the real fix: rotation and an alert before it is full.

### task
Since a few minutes every new order fails with a 500, but the health check is green. Try it: `curl -i -d '{"sku":"mug"}' http://localhost/orders`.

Find out what fills the disk and make room again, so that orders are saved. The orders in `/var/lib/shop-api` and the backup in `/var/backups` **must not be lost**, and no service may be down in the end.

### hints
1. The app's log says why it can't save. Then ask for the free space of all disks.
2. Walk down from the root with a tool that adds up folders. You need sudo to see everything.
3. Of the big files, only one can go without a loss. What do the names tell you?

## step space-that-is-not-there
title: Full, but there is no big file
kind: code
lang: shell
check: script
minutes: 7

### concept
Sometimes `df` says the disk is full, but `du` finds nothing. The reason: `rm` removes only the **name**. As long as a process has the file **open**, its content stays on the disk. `df` asks the file system, which counts it; `du` adds up names, and there is none.

This happens when someone deletes the log of a running program, or when log rotation doesn't tell the program to open a new file.

```bash
sudo lsof +L1          # open files with fewer than 1 name
```

shows them as `(deleted)`, with the process, its PID and the size. Ways to get the space back:

- **restart** (or reload) the process, so that it closes the file;
- if you can't restart it: empty the file through the process's own handle: `sudo truncate -s 0 /proc/PID/fd/N`, where N is the number in lsof's FD column.

The same effect is useful too: a running program can be replaced on the disk while the old version goes on.

### interview
When df and du disagree, a process still holds a deleted file open. lsof +L1 shows it with the PID. Restarting or reloading that process frees the space, and if I can't restart it, I truncate the file through /proc/PID/fd. To prevent it, log rotation has to signal the program or use copytruncate.

### task
The disk is full again, and this time a colleague has "already deleted the big log", which didn't help. Find out who holds the space, and free it. In the end the service that it belongs to must be running.

### hints
1. Compare what df says with what du finds.
2. List the open files that have no name any more. You need sudo to see those of other users.
3. Find the service of that process, and make it let go of the file.

## step inodes
title: "Predict: space left, and still no space"
kind: predict
minutes: 4
answer: 1

### concept
A file system has a second limit: the number of **inodes**, one for each file, folder and link. On ext4 it is fixed when the disk is formatted. Millions of tiny files can use them all up, while most of the space is free. The error text is the same as for a full disk.

`df -i` shows them. To find the folder with too many files:

```bash
sudo find / -xdev -type f | cut -d/ -f1-4 | sort | uniq -c | sort -rn | head
```

Typical causes: session files that nobody cleans up, a mail queue, a cache with one file per key, `node_modules` in many old releases.

A folder with a million files also breaks `rm *` ("Argument list too long"), because the shell would have to write all names into one command. `find folder -type f -delete` has no such limit.

### interview
"No space left on device" has two causes: no blocks or no inodes. So I check df -h and df -i. When the inodes are used up, I look for a folder with a huge number of small files, often sessions or a cache, delete them with find, and then add a clean-up job.

### task
A PHP site can't save uploads any more. What is the cause?

```
$ touch /var/www/uploads/test
touch: cannot touch '/var/www/uploads/test': No space left on device
$ df -h /var/www
Filesystem      Size  Used Avail Use% Mounted on
/dev/vda1        49G   18G   29G  39% /
$ df -i /var/www
Filesystem      Inodes   IUsed   IFree IUse% Mounted on
/dev/vda1      3276800 3276800       0  100% /
```

### choices
1. A process holds a big deleted file open
2. There are too many files: every inode is taken, so no new file can be made
3. The user has no right to write in that folder
4. The disk is mounted read-only after an error

### why
29 GB are free, but `IFree` is 0: no new file can get an inode, not even an empty one. A deleted open file would make `Use%` high. Missing rights say "Permission denied", and a read-only disk says "Read-only file system". The error text tells the cases apart when you read it exactly.
