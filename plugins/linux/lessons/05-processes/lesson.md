---
id: processes
title: Processes and signals
order: 5
minutes: 28
interviewWeight: 3
topics: [linux, process, signals, SIGTERM, SIGKILL, zombie, nohup, pid 1, containers]
---

## step stop-it-nicely
title: Find a process and stop it properly
kind: code
lang: shell
check: script
minutes: 7

### concept
A **process** is a running program. It has a number (PID), a parent (PPID), a user, and open files. See them with

- `ps aux`: all of them, with CPU and memory; `ps -ef` also shows the parent; `ps -eo pid,ppid,stat,etime,cmd` only what you want;
- `pgrep -a name`: the PIDs of processes with that name; `pstree -p`: as a tree;
- `top`: live. In a script, `top -bn1 | head`.

You talk to a process with **signals**. `kill` sends one, and the name is misleading: the default is a polite request.

| Signal | Number | Meaning |
|---|---|---|
| SIGTERM | 15 | "please stop": the default of `kill`, `docker stop`, systemd and Kubernetes. The program can finish its work first |
| SIGINT | 2 | Ctrl+C |
| SIGHUP | 1 | the terminal closed; for many servers: read your configuration again |
| SIGKILL | 9 | the kernel removes it at once. It **can't be caught**: no clean-up, half-written files, lost requests |
| SIGSTOP / SIGCONT | 19 / 18 | pause and go on |

So: `kill PID`, wait a few seconds, look again. Only then `kill -9 PID`. `pkill name` and `killall name` go by name: run `pgrep -a name` first, to see whom you would hit.

### interview
Kill sends SIGTERM by default, which a program can catch to finish requests and close files. SIGKILL can't be caught, so the process gets no chance to clean up, and I use it only when SIGTERM didn't work after a few seconds. Docker, systemd and Kubernetes do exactly this: TERM, a grace period, then KILL.

### task
`report-worker` has been writing the monthly report for hours and must make room. It knows how to stop: when asked politely, it completes the report and removes its lock.

Stop it so that `~/reports/report.csv` is complete and there is no `~/reports/report.lock`. The process `report-mailer` must go on running.

### hints
1. Find the process by its name, and check that the name hits only one.
2. The default signal is the right one. Look into the folder afterwards.

## step survive-logout
title: Keep a job running after you log out
kind: code
lang: shell
check: script
minutes: 7

### concept
`cmd &` starts a job **in the background**: you get the prompt back. `jobs` lists them, `fg` brings one to the front, Ctrl+Z pauses the current one and `bg` lets it go on in the background. `$!` is the PID of the last one.

But it still belongs to your terminal. When the SSH connection drops, the shell gets **SIGHUP** and passes it on to its jobs, and they end. Ways out:

- `nohup cmd > out.log 2>&1 &`: the command ignores SIGHUP. Without a redirect, its output goes to `nohup.out`;
- `disown` after the start: the shell forgets the job;
- `tmux` or `screen`: a terminal that lives on the server, and you come back to it. Best for work you want to watch;
- a **systemd service** for everything that should always run. nohup is for a one-time job, not for your API: nothing restarts it after a crash or a reboot.

### interview
A background job still gets a SIGHUP when the terminal closes. For a one-time job I use nohup with the output redirected, or I work in tmux, so I can come back to it. For a real service I never do that: I write a systemd unit, which restarts it and starts it at boot.

### task
`~/bin/import` runs for about an hour and prints its progress. Start it so that it **goes on after you log out**:

1. its output and its errors go to `~/import.log`;
2. its process ID is in `~/import.pid`;
3. your terminal is free again at once.

The check will close your terminal and then see if the import still runs.

### hints
1. Three parts are needed: make the command ignore the hang-up, redirect both streams, and put it in the background.
2. The shell knows the process ID of the last background job in a special variable. Save it directly after the start.

## step zombies
title: Zombies, and who is to blame
kind: code
lang: shell
check: script
minutes: 7

### concept
When a process ends, the kernel keeps one small thing: its exit code, until the **parent** asks for it with `wait()`. In between, the process is a **zombie**: state `Z`, shown as `<defunct>`. It has no memory and no open files, only a PID.

- You can't kill a zombie: it is dead already. `kill -9` does nothing.
- A few for a moment are normal. Hundreds mean that the **parent has a bug**, and in the end there are no PIDs left ("fork: Resource temporarily unavailable").
- The cure is the parent: fix it, or restart it. When the parent ends, its children are adopted by PID 1, which waits for them, and the zombies are gone.

The second letter in `STAT` tells more: `R` runs, `S` sleeps, `D` waits for the disk or network and **can't be interrupted**, not even by SIGKILL, `T` is stopped.

`ps -o ppid= -p PID` gives the parent. And `systemctl status PID` tells which service a process belongs to.

### interview
A zombie has finished, but its parent hasn't read its exit code yet, so only the entry in the process table is left. Killing it does nothing. I look up the parent and fix or restart that, because then PID 1 adopts the zombies and cleans them up. In a container, the main process is PID 1 and often doesn't do that, which is why there is docker run --init.

### task
Monitoring reports zombies on `web-1`.

1. Write the PID of the **parent** of the zombies into `~/parent.txt`.
2. Get rid of them by restarting the **service** that the parent belongs to. Leave all other services alone.

### hints
1. Print state, PID and parent PID of all processes, and keep those whose state starts with Z.
2. Ask systemd which unit the parent's PID belongs to, then restart that unit.

## step pid-one
title: "PID 1: why docker stop takes ten seconds"
kind: code
lang: shell
check: script
minutes: 7

### concept
In a container, your start command is **PID 1**, and the kernel treats PID 1 in a special way: a signal that it has **no handler** for is ignored, SIGTERM too.

Now look at an entrypoint script that ends with `node server.js`. The shell is PID 1 and node is its child. `docker stop` sends SIGTERM to PID 1, the shell. It doesn't react and **doesn't pass it on**. Nothing happens for 10 seconds, then comes SIGKILL: open requests are cut off, and every deploy is slow.

The cure is one word. `exec node server.js` **replaces** the shell by the program: no new process, the same PID. Then the app is PID 1 and gets the signal itself.

- In a Dockerfile, `CMD node server.js` (shell form) starts `/bin/sh -c` around your app; `CMD ["node", "server.js"]` (exec form) doesn't.
- `npm start` as the command is another process in between. Start node directly.
- The app must also **handle** SIGTERM: stop taking requests, finish the open ones, exit.

The shell waits for its child, and the exit code then is 143 (128 + 15) after a TERM without a handler, or 137 after a KILL.

### interview
If docker stop takes ten seconds, the SIGTERM isn't reaching my app. Usually a shell script or the shell form of CMD is PID 1 and doesn't forward signals. I use the exec form, and exec in an entrypoint script, so my process becomes PID 1, and I handle SIGTERM in the app. Otherwise Docker sends SIGKILL after the grace period and requests are lost.

### task
The editor is the file `entrypoint.sh` of a container. It sets the port and starts the app, but stopping the container takes 10 seconds and the app never logs that it shuts down.

Change the script so that the app gets the SIGTERM and stops at once. The port must still be 4000. The check starts your script as PID 1 of a container and then does what `docker stop` does.

### hints
1. Who is PID 1 when the container runs, and who should be?
2. The shell has a word that replaces itself by a program instead of starting a child.
