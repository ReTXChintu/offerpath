---
id: systemd
title: Services with systemd and journalctl
order: 6
minutes: 30
interviewWeight: 3
topics: [linux, systemd, systemctl, journalctl, unit file, restart, oom]
---

## step it-will-not-start
title: A service won't start
kind: code
lang: shell
check: script
minutes: 7

### concept
**systemd** is PID 1 on most servers. It starts everything else, restarts what crashes and collects the logs. What it manages is a **unit**: `nginx.service`, a `.timer`, a `.socket`.

| You want | Command |
|---|---|
| how is it, with the last log lines | `systemctl status shop-api` |
| start, stop, restart | `systemctl restart shop-api` |
| read its configuration again, if it can | `systemctl reload nginx` |
| start it at boot / not | `systemctl enable` / `disable` (`--now` also starts or stops it) |
| everything that failed | `systemctl --failed` |
| its unit file, with changes | `systemctl cat shop-api` |
| its full log | `journalctl -u shop-api` |

**Started** and **enabled** are different things: started is now, enabled is after the next boot.

When it won't start, don't guess. `status` shows the exit code, `journalctl -u shop-api -n 30 --no-pager` what the program itself said, and `systemctl cat` how it is started. A service that fails five times in ten seconds gets "start request repeated too quickly": systemd stops trying, and for a moment even your own start is refused (`systemctl reset-failed shop-api` clears the counter).

### interview
I look at systemctl status first, for the state and the exit code, and then at journalctl -u with the last lines, because the program usually says what is missing. If not, I read the unit file with systemctl cat and check the user, the paths and the environment file. And I know that enabled and started are two different things.

### task
Since this morning's change the app is down: `curl http://localhost/health` gives a 502. Find out why `shop-api` doesn't start, and repair it.

The database's password for this lab is `lab-secret`. The app **must keep using the database**, so don't take that setting out.

### hints
1. Ask systemd for the state, then read what the program wrote to its log before it ended.
2. The unit says which file the environment comes from. That file belongs to root.
3. Add the missing line to the file, then start the service.

## step write-a-unit
title: Write a unit file
kind: code
lang: shell
check: script
minutes: 9

### concept
A unit file is small:

```ini
[Unit]
Description=Shop API
After=network.target

[Service]
User=shop
WorkingDirectory=/srv/shop/current
EnvironmentFile=/etc/shop-api/env
ExecStart=/usr/bin/node dist/main.js
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

- `ExecStart` needs an **absolute path** and is **not run by a shell**: no pipes, no `&&`, no `>`.
- `Restart=on-failure` starts it again after a crash or a signal, but not after a clean exit with 0; `always` does it then as well. `systemctl stop` is always respected. `RestartSec` is the pause in between.
- `User=`: never run your app as root.
- `EnvironmentFile=` has plain `NAME=value` lines. It isn't a script: no `export`, no `$OTHER`.
- `After=` is only the **order**, not "needs". `WantedBy=multi-user.target` is what `enable` uses: without an `[Install]` section there is no start at boot.
- `TimeoutStopSec=90` is the time between SIGTERM and SIGKILL.

Write to stdout: the journal takes it. After you changed a unit file: `systemctl daemon-reload`, then restart.

### interview
I give a Node app a unit with its own user, an environment file, an absolute ExecStart, Restart=on-failure and WantedBy=multi-user.target, so it comes back after a crash and after a reboot. The app logs to stdout, which ends up in the journal. After every change to the file I run daemon-reload.

### task
The editor is the file `/etc/systemd/system/worker.service`. Write the unit for the queue worker:

- the program is `/opt/worker/run`; it needs the variables in the file `/etc/worker.env`;
- it runs as the user `worker`, after the network is up;
- after a **crash** it starts again, 5 seconds later;
- it can be enabled for the normal start of the server.

The check reloads systemd, enables and starts your unit, kills the process, and looks what happens.

### hints
1. Three sections: what it is, how it runs, when it starts at boot.
2. Use the example above and change what the task says. The pause before a restart has its own setting.

## step search-the-journal
title: Search the journal
kind: code
lang: shell
check: script
minutes: 6

### concept
The journal keeps the output of all services, the kernel's messages and logins in one place, with fields you can filter by:

```bash
journalctl -u shop-api -f                         # follow one service live
journalctl -u shop-api --since '10 min ago'
journalctl --since '2026-11-06 11:00' --until '2026-11-06 12:00'
journalctl -p err -b                              # errors and worse, since the last boot
journalctl -k                                     # the kernel: disks, network, out-of-memory
journalctl -u shop-api -o json-pretty -n 1        # all fields of one entry
journalctl -u shop-api -o cat                     # only the message
```

Priorities, as in syslog: 0 emerg, 1 alert, 2 crit, 3 **err**, 4 warning, 5 notice, 6 info, 7 debug. `-p err` means 3 **and lower numbers**, so worse. What a program just prints to stdout gets `info`, so `-p err` finds only programs that set a level.

- `-b -1` shows the boot before this one, if the journal is kept on disk (the folder `/var/log/journal` exists). Otherwise it is in memory and gone after a restart.
- `journalctl --disk-usage`, `--vacuum-time=7d` and `SystemMaxUse=` in `/etc/systemd/journald.conf` keep it small.

Nginx and others also write their own files in `/var/log`. `logrotate` renames and compresses those, and deletes old ones.

### interview
I filter the journal by unit, time and priority: journalctl -u with --since and --until for the incident window, and -p err for the level. -f follows live, -k shows the kernel, where I look for out-of-memory kills. And I check that the journal is persistent, otherwise the log of the crash is gone after the reboot.

### task
In this step it is 14:00. Customers say that paying failed "**between 11 and 12**". Write the **error** messages that the service `payments` logged from 11:00 to 12:00 today into `~/payment-errors.txt`. Nothing else should be in it: no infos, no other times and no other services.

### hints
1. Look at everything this service logged today first.
2. You need three filters: the unit, the priority, and both ends of the time.

## step killed-for-memory
title: Killed again and again
kind: code
lang: shell
check: script
minutes: 8

### concept
When memory runs out, the kernel's **OOM killer** chooses a process and sends it SIGKILL. The program can't log anything; it is just gone. Traces: exit code **137**, systemd says `code=killed, status=9/KILL` and `Result: oom-kill`, and the kernel writes `Out of memory: Killed process 812 (node)` (`journalctl -k`).

It happens in two ways: the whole **machine** is out of memory, or one **control group** is over its own limit, although the machine has plenty. Every systemd service and every container runs in a control group. `MemoryMax=300M` in a unit is the same thing as `docker run -m 300m` or `limits.memory` in Kubernetes ("OOMKilled").

Don't edit a unit that a **package** installed in `/usr/lib/systemd/system` (or `/lib/…`): the next update overwrites it. Put a **drop-in** beside it:

```ini
# /etc/systemd/system/thumbs.service.d/memory.conf
[Service]
MemoryMax=80M
```

`systemctl edit thumbs` makes that file for you in an editor; here you write it yourself. Then `daemon-reload` and restart. `systemctl cat` shows the unit with all drop-ins.

A higher limit is right when the program needs it. If its memory grows for hours, that is a **leak**, and a higher limit only buys time. For Node, set `--max-old-space-size` below the limit, so that you get a JavaScript error with a stack instead of a silent kill.

### interview
If a process disappears without a log line, I suspect the OOM killer: exit code 137, and "Killed process" in the kernel log. I check if the whole machine was out of memory or only the control group, meaning the unit's or container's own limit. Then I look at the memory over time: stable but above the limit means raise it, always growing means a leak. I change packaged units with a drop-in, not in the original file.

### task
The service `thumbs` makes preview pictures, and it dies over and over. Find out why. It really needs about 40 MB.

Give it a limit of **80 MB** with a **drop-in**, so that it stays up. Don't change the package's own unit file, and don't take the limit away.

### hints
1. Read the state of the service, its log and the kernel's messages. Who killed it, and because of which limit?
2. A drop-in is a file that ends in .conf, in a folder named after the unit with .d at the end, below /etc/systemd/system.
3. Systemd must read its files again before the restart.
