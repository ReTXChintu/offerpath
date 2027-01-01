# Linux and shell interview questions

Short model answers. Say them in your own words, and link them to something you have done: a server at work, or a case you practised here. If you have only practised something in this lab, say so. The scenario questions have no single right answer: the interviewer wants to hear the order in which you look, how you get users working again, and what you change so that it doesn't happen twice.

## Files and text

### 1. What is the difference between a hard link and a symbolic link?
A hard link is a second name for the same inode, so the data stays until the last name is removed. It works only inside one file system and not for folders. A symbolic link is a small file that holds a path. It can point to folders and across disks, but it breaks when the target moves. Deploys often use a symbolic link named current.

### 2. What happens when you delete a file that a process has open?
rm removes the name. The content stays on the disk until the last process closes the file, so the space isn't free yet. df counts it, du doesn't see it. `lsof +L1` shows such files, and restarting or reloading the process frees the space.

### 3. How would you find the ten clients with the most requests in an access log?
I cut out the first field, then sort, `uniq -c`, `sort -rn` and `head`. The first sort is needed, because uniq only merges lines that are next to each other. For a sum or an average per client I use awk with an array.

### 4. Explain `> out.log 2>&1`. Does the order matter?
It sends stdout to the file, and then stderr to where stdout goes now, so both end up in the file. Redirects are set up from left to right. With `2>&1 > out.log`, stderr gets the old target, the terminal, and only stdout goes to the file.

### 5. Why should you quote variables in the shell?
An unquoted variable is split at spaces, and stars in it are expanded to file names. A file called `old report.txt` becomes two arguments, which with rm deletes the wrong files. With double quotes the value stays one argument. Single quotes stop the shell from filling in anything.

## Permissions

### 6. What do the modes 640 and 755 mean, and what does x mean on a folder?
640 means the owner reads and writes, the group reads, others get nothing: right for a secret that a service reads through its group. 755 means the owner can do everything, and everyone else can read and run it. On a folder, x is the right to go into it and reach the files. To delete a file, you need w on its folder, not on the file.

### 7. Scenario: a service can't start and logs "Permission denied" for its configuration file. How do you go about it?
I find out which user the service runs as, and try the same access as that user with `sudo -u`. Then I look at owner, group and mode of the file and of every folder on the way, with `namei -l`. I give exactly the missing right, usually through the group. I don't use 777.

### 8. What are setuid, setgid and the sticky bit?
Setuid on a program makes it run as the file's owner, which passwd needs. It's a risk, so I check which files have it. Setgid on a folder makes new files inherit the folder's group, which is right for a shared team folder. The sticky bit on a folder like /tmp lets only the owner delete a file there.

### 9. How do you let a deploy user restart one service, and nothing else?
With a sudoers rule for exactly that command, with the full path and the arguments, and NOPASSWD because a pipeline can't type a password. I check the file with `visudo -c`. I avoid rules for editors and pagers, because they can open a root shell.

## Processes and services

### 10. What is the difference between SIGTERM and SIGKILL?
SIGTERM asks the process to stop, and the program can catch it to finish its requests and close files. SIGKILL can't be caught: the kernel removes the process at once, with no clean-up. I send TERM, wait, and only then KILL. systemd, Docker and Kubernetes do the same with a grace period.

### 11. What is a zombie process, and how do you get rid of it?
It has ended, but its parent hasn't read its exit code yet, so only the entry in the process table is left. You can't kill it. I find the parent and fix or restart that. Then PID 1 adopts the zombies and cleans them up.

### 12. Scenario: each deploy takes ten seconds longer than it should, because `docker stop` hangs. Why?
Most likely the SIGTERM doesn't reach the app. Often a shell is PID 1, from an entrypoint script or the shell form of CMD, and it doesn't pass the signal on. And for PID 1 a signal without a handler is ignored. I use the exec form, or `exec` at the end of the script, and the app handles SIGTERM itself.

### 13. What belongs in a systemd unit for a Node app?
Its own user, an absolute ExecStart, an EnvironmentFile, `Restart=on-failure` with a short pause, and `WantedBy=multi-user.target`, so that it starts at boot once it's enabled. The app writes to stdout, and journalctl has the log. After a change to the file: daemon-reload, then restart.

### 14. Scenario: a process disappears every few hours, with no error in its log. What do you suspect?
The out-of-memory killer. It sends SIGKILL, so the program can't log anything. I look for "Killed process" in `journalctl -k`, for `Result: oom-kill` in systemctl status, or for exit code 137 and OOMKilled in containers. Then I check whether the machine or only the control group was out of memory, and watch the memory over time. If it always grows, it's a leak, and I take heap snapshots. If it's stable but above the limit, I raise the limit. For Node I set the heap limit below the container's limit.

## Resources

### 15. `free` shows almost no free memory. Is that a problem?
Usually not. Linux uses spare memory as cache for files and gives it back when programs need it. I look at the column "available". A problem is when available is small, the machine swaps all the time, or the kernel kills processes.

### 16. What does the load average tell you?
How many processes were running, waiting for a CPU, or waiting for the disk, averaged over 1, 5 and 15 minutes. I compare it with the number of CPUs. If the load is high but the CPU is idle, processes wait for storage, and then the iowait value in top is high.

### 17. Scenario: "No space left on device", but `df -h` shows 40% used. What now?
I check the inodes with `df -i`. Millions of small files, such as sessions or a cache, can use them all up. I find the folder with the most files, delete the old ones with find, because `rm *` fails with too many arguments, and add a clean-up job. If df had shown 100% with no big file to be found, I'd look for deleted files that are still open.

## Network

### 18. What do "connection refused" and "connection timed out" tell you?
Refused means the machine answered, and nothing listens on that port: the service is down, or it listens on another port or address. Timed out means no answer at all, which is usually a firewall, a security group or a wrong address. A name that can't be resolved is a third case, and a 502 a fourth: there the proxy works, but the app behind it doesn't.

### 19. Scenario: `curl localhost:3000` works on the server, but another machine gets "connection refused". Why?
The app most likely listens on 127.0.0.1, which only accepts local connections. I check with `ss -ltnp`. I bind it to 0.0.0.0 or the private address and restrict access with a firewall, or I keep it on loopback and put nginx in front. In a container it's the same: an app that listens on 127.0.0.1 inside can't be reached through a published port.

### 20. How do SSH keys work, and why would the server refuse a key?
The private key stays with me, and the public key is a line in authorized_keys of the user on the server. I prove that I have the private key without sending it. A common reason for a refusal is that the .ssh folder or the file can be written by others: sshd then ignores it. The client only says "permission denied", the reason is in the server's log. Other reasons are the wrong user or the wrong key being offered.

## Scripts and automation

### 21. What does `set -euo pipefail` do, and where are its gaps?
`-e` stops at the first failing command, `-u` makes an unset variable an error, and pipefail makes a pipeline fail if any part fails. `-e` doesn't react inside conditions, after `&&` and `||`, or in functions called there. And `local x=$(cmd)` hides the error, so I declare first and assign after that.

### 22. Scenario: a cron job works by hand, but not at night. What do you check?
First whether it ran at all, in the cron log in the journal. Then the differences: cron has a minimal PATH, starts in the home folder, uses sh and doesn't read my profile. And a percent sign in a crontab has a special meaning. I use full paths, redirect stdout and stderr to a log, and test with a job in the next minute. For important jobs I prefer a systemd timer, and I alert when the last success is too old.

### 23. Scenario: the site returns 502 since a deploy ten minutes ago. You have SSH. What do you do?
I check with curl that it's a 502 for every page. That means nginx works and the app behind it doesn't. I look at systemctl status and the last lines of the app's log for a minute, and save them. If the reason isn't obvious at once, I switch back to the last release, because users come first. Then I find the cause with the saved log: a missing variable, another port, a file the service user can't read. Afterwards I add what was missing to the pipeline: a health check after the deploy, with an automatic rollback.

### 24. Scenario: the server is slow. Describe your first five minutes.
I ask what is slow and since when, and what changed. Then one minute for the machine: uptime for the load, free for memory, df for the disks, and top to see whether the CPU is busy or waits for the disk. Then which process it is. If the machine is fine, I look at the app: its log, its response times in the nginx log, and its database, since a slow query is a more common reason than a slow server. I change one thing at a time and write down what I saw.
