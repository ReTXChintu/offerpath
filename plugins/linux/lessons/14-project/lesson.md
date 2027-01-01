---
id: project
title: "Project: a log report and a safe deploy"
order: 14
minutes: 50
interviewWeight: 2
topics: [bash, shell scripting, deployment, rollback, health check, logs]
project: true
---

## step log-report
title: A log report for the morning
kind: code
lang: shell
check: script
minutes: 20

### concept
Now you put the pieces together: a script that the team can run by hand, and cron every morning.

What makes it good is not only the numbers:

- It says how it wants to be called, and its **exit code** tells others what happened. Here, "too many errors" gets a code of its own, so that a monitor can react without reading the text.
- It works with the cases nobody thinks of: an empty log (a division by zero!), a file name with a space.
- Its output has a fixed form, so that the next program can read it.

Read the file **once** with one awk program and collect everything in variables and arrays, or use several small pipelines. For a big file, once is much faster; for a small one, clear beats fast.

Under `set -e`, remember that `grep` ends with 1 when it finds nothing. For a report, zero errors are good news and not a failure.

Bash can't calculate with decimals. Let awk do it: `awk -v a=37 -v b=600 'BEGIN { printf "%.1f", 100 * a / b }'`.

### interview
I wrote a small report script over access logs as an exercise: requests, error rate, the worst paths, and a separate exit code when the error rate is above the limit, so a monitor can use it. I paid attention to the edge cases, such as an empty log and grep returning 1 when nothing matches. For real monitoring I'd use metrics and alerts, but a script like this is fast to write during an incident.

### task
Write `~/report.sh <access log>`. For the log form of lesson 2 (path in field 7, status in field 9, seconds in the last field) it prints exactly this form on stdout:

```
requests: 600
errors: 37 (6.2%)
slowest: 2.981 /orders
top errors:
21 /orders
9 /cart
4 /login
```

- An **error** is a status from 500 to 599. The rate has one decimal.
- **slowest**: the longest time and its path.
- **top errors**: up to three paths with the most errors, most first. Without any error, the line `top errors:` is the last one.
- An **empty** log gives `requests: 0`, then `errors: 0 (0.0%)`, and no more lines.

Exit codes: **0** all is well, **3** more than 5% errors (the report is printed too), **2** called without a file name or with more than one, **1** the file can't be read. For 1 and 2, there is a message on stderr and nothing on stdout.

### hints
1. First the frame: the check of the arguments and of the file, each with its own exit code. Test that before any numbers.
2. One awk program can count requests and errors, remember the slowest, and count errors per path in an array.
3. Get the numbers into variables first. Then you can decide about the empty log and, at the very end, about the exit code.

## step deploy-with-rollback
title: Deploy with a health check and a rollback
kind: code
lang: shell
check: script
minutes: 30

### concept
The last script does what many teams pay a tool for. The steps:

1. **Check** everything before you touch the live system.
2. **Copy** the release into its own folder. The old one stays where it is.
3. **Switch** the link, **restart** the service. Remember where the link pointed before.
4. **Ask the health address**, several times, because the app needs a moment: a loop with a limit. Compare the **version** too, or you might be talking to the old process.
5. Not healthy in time? **Switch back**, restart, and end with an error, so that the pipeline is red.
6. **Tidy up** old releases, but keep some for the next rollback.

```bash
for _ in {1..10}; do
  if curl -sf -m 2 http://localhost/health | grep -q "\"$version\""; then healthy=1; break; fi
  sleep 1
done
```

`curl -f` makes an HTTP error an exit code. The condition of an `if` may fail without ending the script, even under `set -e`.

A trap on the way back: a release that crashes is started again and again, and after five tries in ten seconds systemd refuses more starts for a while, also the one of your rollback ("start request repeated too quickly"). `systemctl reset-failed shop-api` clears that counter, so do it before each restart.

This deploy has a short gap, because there is one process and it restarts. To avoid it you need two copies behind the proxy, and you restart one at a time. And a rollback of the code doesn't roll back the **database**: a migration must work with the old version too.

### interview
My deploy copies the release into its own folder, switches a symlink, restarts the service and then polls the health endpoint until it reports the new version. If that doesn't happen in time, it points the link back, restarts and fails the pipeline. I built this by hand in a practice environment to understand what the tools do. With one instance there is a short gap, so for zero downtime I'd run two behind the proxy and restart them in turn.

### task
Write `~/deploy.sh <folder>`. The folder's **name** is the release's name, and its file `VERSION` has the version, for example `~/incoming/2026-11-06` with `1.5.0`.

1. Without exactly one argument: usage on stderr, exit code **2**. If the folder or its `VERSION` is missing, or if that release is already in `/srv/shop/releases`: a message on stderr, exit code **1**, and nothing changes.
2. Copy it to `/srv/shop/releases/<name>`, point `/srv/shop/current` to it, and restart `shop-api`.
3. If `http://localhost/health` answers with the new version within about 10 seconds: exit code **0**, and only the **3 newest** releases stay.
4. If not: point the link back to the release that was live before, restart, and exit with **1**. The site must answer again with the old version when your script ends.

You run it as `dev`, and `sudo` needs no password. The files must be readable for the user `shop`. This check plays several deploys, so it can take up to a minute. The names are dates without spaces, so their alphabetical order is their age.

### hints
1. Write down the release that is live now before you change the link. You need it for the way back.
2. Put "point the link to this release and restart" into a function: you need it twice. Another one can wait until a given version answers.
3. After a rollback, wait for the old version in the same way, and only then end with an error.
4. The old version doesn't come back after a release that crashes? Read the service's log: systemd counts the failed starts.
5. Under "stop at the first error", a restart that fails would end the script before the rollback. Decide what should happen in that case.
