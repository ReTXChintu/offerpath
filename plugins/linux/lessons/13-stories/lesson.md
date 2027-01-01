---
id: stories
title: "The site is down: what do you do first?"
order: 13
minutes: 24
interviewWeight: 3
topics: [linux, debugging, troubleshooting, incident, 502, permissions]
---

## step first-five-minutes
title: "Predict: the first five minutes"
kind: predict
minutes: 6
answer: 1

### concept
"The site is down, you have SSH. What do you do?" The interviewer wants to hear an **order**, not a list of commands. A good one goes from the user inwards:

1. **What exactly is broken, and since when?** Everything or one page, everyone or one customer? Look yourself: `curl -i https://…`. The kind of error already rules half of it out.
2. **What changed?** A deploy, a setting, a certificate, traffic. Most incidents follow a change, and the fastest repair is to take it back.
3. **The machine**, one minute: `uptime` (load), `free -h`, `df -h` and `df -i`, `dmesg | tail` or `journalctl -k` (out of memory, disk errors).
4. **The services**: `systemctl --failed`, `systemctl status nginx shop-api`, `ss -ltnp`.
5. **The logs**, from the front to the back: nginx's error log, then the app's journal, at the time when it began.
6. **What it depends on**: database, DNS, other APIs, from **this** machine.

Then: **first make it work again** (roll back, restart, switch a feature off), then look for the cause. Save the evidence before a restart: the last log lines, `ps`, `ss`. Tell people what you know. Afterwards, write down what happened and what prevents it: an alert, a limit, a test.

Change one thing at a time. And don't restart blindly: it can hide the cause, and an hour later you are back.

### interview
First I look at the symptom myself with curl and ask what changed, because most outages follow a deploy or a config change. Then I check the machine for a minute, load, memory, disk, then the services and ports, then the logs from nginx to the app. My first goal is to get users working again, often with a rollback, but I save the logs before I restart anything. The root cause and the follow-ups come after that.

### task
`curl -i https://shop.test` gives **502 Bad Gateway** for all pages since 10:42. At 10:40 there was a deploy. You are on the server. Which plan is the best?

### choices
1. Reboot the server: most problems are gone afterwards, and it is quick
2. Look at the app's status and last log lines for a minute; if the reason isn't obvious at once, roll back to the last release, and find the cause afterwards with the saved log
3. Stay with the new release and read through the code changes until you have found the bug
4. Add more servers behind the load balancer, since 502 means too much traffic

### why
502 tells you that nginx works and the app behind it doesn't answer. With a deploy two minutes earlier, the release is the first suspect, and a rollback is fast and safe. One minute for the log first, because it often names the reason and is your evidence. A reboot starts the same broken release again and can lose a log that is only in memory. Reading code while customers wait takes too long. More servers would run the same release.

## step after-the-hardening
title: "Story: after the security check"
kind: code
lang: shell
check: script
minutes: 9

### concept
Read what each layer says, and go on to the one it points at.

- `curl`: 502, so nginx answers, and the app doesn't.
- `systemctl status`: is the app running? If not, which **code**? Besides the codes of your program, systemd has its own, when it can't even start it:

| Code | Meaning |
|---|---|
| `200/CHDIR` | it can't go into the WorkingDirectory |
| `203/EXEC` | it can't run the program: not there, not executable, or **no way to it** |
| `217/USER` | the user doesn't exist |
| `226/NAMESPACE` | a sandbox setting failed |

- Then try the same thing as the **same user**: `sudo -u shop /srv/shop/current/bin/server`. Your own user may be allowed what the service isn't.

Remember: for a path, every folder on the way needs `x` for that user. `namei -l /srv/shop/current/bin/server` prints owner and mode of each part, and follows links too.

### interview
I follow the chain: a 502 means the app behind nginx isn't answering, systemd tells me why it isn't running, and status 203 means the program couldn't even be executed. Then I try the command as the service's user and check every folder on the path with namei -l. I repair exactly the missing right, instead of opening everything with a recursive chmod.

### task
Last night someone "made the server more secure" and tightened some permissions. Since then the site answers 502.

Get it running again. Don't take back more than necessary:

1. the site works, and `shop-api` runs as the user `shop`, as before;
2. nobody except `deploy` (and root) can **change** anything below `/srv/shop`;
3. `/etc/shop-api/env` is still not readable for everyone.

### hints
1. Nginx, then systemd, then the program itself: what does each of them say? The number in the status line means something.
2. Look at each folder on the way to the program, and ask what the user shop may do there.
3. To go through a folder needs one single right.

## step only-the-orders
title: "Story: only the orders fail"
kind: code
lang: shell
check: script
minutes: 9

### concept
The hard cases are the **partial** ones: the health check is green, the home page works, and customers still complain. So:

- **Do what the customer does**, with the same method and data: `curl -i -d '{"sku":"mug"}' http://localhost/orders`. A health check that only says "the process lives" proves little.
- Compare a request that works with one that doesn't: reading against writing, one customer against another.
- Search the log **at that moment**: `journalctl -u shop-api -f` in one terminal, the request in the other.
- Ask the operating system when the program isn't clear. `sudo strace -f -p PID -e trace=file` shows which files it opens, and the error for each: `EACCES` (not allowed), `ENOENT` (not there), `ENOSPC` (no space), `EMFILE` (too many open files).

A common origin: someone did an emergency repair **as root**, for example `sudo cp backup.json data.json`. The new file belongs to root, and the service, which isn't root, can read it but not write to it. `sudo -u shop cp …`, or `cp -a` / `install -o shop -g shop`, avoids that.

### interview
If only some requests fail, I repeat exactly what the user does, and compare it with a request that works. Then I look at the app's log at that moment, and if that isn't clear I use strace to see which system call fails and with which error. Files that belong to root after a manual repair are a classic. I also question the health check: it was green, so it should test a write as well.

### task
At night a colleague restored the orders from a backup by hand. Since this morning the shop **looks** fine and `/health` is green, but **no new order is saved**.

Find the reason, and repair it so that

1. a new order is saved again;
2. all **restored** orders are still there;
3. the file is not writable for everyone.

### hints
1. Send an order yourself and read the app's log directly afterwards.
2. Who owns the file now, and which user does the service run as?
