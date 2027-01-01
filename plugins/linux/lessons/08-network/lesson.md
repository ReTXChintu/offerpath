---
id: network
title: Ports, names and connections
order: 8
minutes: 26
interviewWeight: 3
topics: [linux, networking, ports, ss, curl, dns, firewall, connection refused, timeout]
---

## step who-has-the-port
title: Who has my port?
kind: code
lang: shell
check: script
minutes: 7

### concept
A server process **listens** on an address and a port. Only one process can have a certain pair; the next one gets `EADDRINUSE`, "Address already in use".

```bash
sudo ss -ltnp
```

lists them: `-l` listening, `-t` TCP, `-n` numbers instead of names, `-p` the process. Without `sudo` you don't see other users' processes. (`netstat -tlnp` is the older tool, `lsof -i :3000` works too.)

Then find out **what** that process is before you stop it: `ps -fp PID` shows its user, its start time and the command; `systemctl status PID` shows its service, if it has one. A process that someone once started by hand, or an old version that didn't stop, is a typical result.

Ports below 1024 need root, or the capability `cap_net_bind_service`. Your Node app listens on 3000 as a normal user, and nginx takes 80 and 443.

### interview
ss -ltnp with sudo shows which process listens on a port. I look at the command, the user and the start time before I stop anything, because it may be an old version of my own app that someone started by hand. Then I stop it properly and let systemd start the right one, so it doesn't happen again.

### task
Yesterday version 1.4.0 was deployed, but customers still get 1.3.2: look at `curl http://localhost/health`. And the service `shop-api` can't start.

Find the process that has port 3000, stop it, and get the service `shop-api` running with the right version.

### hints
1. The log of the service tells why it can't start.
2. List the listening ports with their processes, with sudo. Then look who started that process, and from which folder.
3. When the port is free, start the service.

## step refused-or-silent
title: "Predict: refused or timed out?"
kind: predict
minutes: 4
answer: 1

### concept
The error of a failed connection tells you **where** to look:

| You see | What happened | Look at |
|---|---|---|
| `Could not resolve host` | no address for this name | the spelling, DNS, `/etc/hosts`, `/etc/resolv.conf` |
| `Connection refused` | the machine answered **"nobody listens here"**, at once | is the service running? the right port? does it listen on this address? |
| `Connection timed out` | **silence**: the packets got no answer | a firewall or cloud security group, a wrong address, the machine is off |
| `No route to host` | the last router can't find the machine | address, network |
| `Connection reset by peer` | it was open, then cut | the program crashed, or a proxy closed it |
| HTTP 502 | the **proxy** works, its upstream doesn't | the app behind nginx |
| HTTP 504 | the upstream took too long | a slow app or query |

Firewalls usually **drop** packets without an answer, so you wait. A closed port on a reachable machine **refuses** within a millisecond. So "refused" is good news: name, network and machine are fine.

### interview
Refused means the machine answered, but nothing listens on that port, so I check the service and the address it binds to. A timeout means no answer at all, which is usually a firewall, a security group or a wrong IP. I also separate them from DNS errors and from a 502, where the proxy is fine but the app behind it isn't.

### task
Your app on a new server can't reach its database: `connect ETIMEDOUT 10.0.3.15:5432`. On the database server itself, `psql` works. From the old app server it works too. What is the most likely cause?

### choices
1. PostgreSQL isn't running
2. A firewall or security group doesn't allow the new server's address
3. The password is wrong
4. The name of the database server can't be resolved

### why
It times out, so the packets are lost on the way, and the old server gets through: the difference is the source address. In the cloud, that is the security group of the database. A stopped PostgreSQL would **refuse** at once. A wrong password needs an open connection first. And the error already shows an address, so the name was resolved.

## step four-connections
title: Test four connections
kind: code
lang: shell
check: script
minutes: 8

### concept
The tools for a quick test, from the name up to HTTP:

```bash
getent hosts db-1          # the address, as your programs would get it (/etc/hosts, then DNS)
dig +short db-1.internal   # asks the DNS server only
nc -zv -w 3 db-1 5432      # can I open this TCP port? -z: no data, -w 3: wait 3 seconds
curl -v http://host/path   # all steps: name, connection, TLS, request, answer
ip addr; ip route          # my own addresses, and the way out
```

`getent` and `dig` can disagree: `/etc/hosts` only counts for the first. `dig` doesn't add the search domain from `/etc/resolv.conf` by itself.

`ping` is a weak test: many networks block it, and it says nothing about a port.

Always set a **limit** when you test: `curl -m 5`, `nc -w 3`. Without one, a dropped packet makes you wait for two minutes.

In a minimal container there is often no nc and no curl. Bash can do it itself: `timeout 3 bash -c '</dev/tcp/db-1/5432' && echo open`.

### interview
I test from the bottom to the top: does the name resolve, with getent, can I open the port, with nc and a short timeout, and does HTTP answer, with curl -v. I run the test from the machine that has the problem, because DNS, routes and firewalls can be different for each one.

### task
The app needs four connections. Test each one from `web-1` and write the result into `~/report.txt`, one line each: host, port, and one of the words `open`, `refused`, `timeout` or `unknown-host`. For example `mail-1 25 open`.

```
db-1     5432
db-1     6379
db-1     27017
cache-1  6379
```

### hints
1. One tool can try each port and say what happened. Give it a limit of a few seconds.
2. Read the exact words of each message, and use the table from the last step.
3. You may write the four lines by hand once you know the results.

## step only-from-here
title: It works on the server, but not from outside
kind: code
lang: shell
check: script
minutes: 7

### concept
A program chooses the **address** it listens on, and that decides who can reach it:

| Listens on | Who can connect |
|---|---|
| `127.0.0.1:3000` | only this machine (the loopback address) |
| `10.0.0.10:3000` | whoever can reach this one network card |
| `0.0.0.0:3000` (or `*`, `[::]`) | everyone, on all network cards |

"curl localhost works, but from another machine the connection is refused" is nearly always this. In a **container** it is the same: an app that listens on 127.0.0.1 inside is not reachable from the host, whatever ports you publish.

Loopback is often what you **want**: with nginx in front on the same machine, the app shouldn't be open to others. If it must be, think about who may reach it: a firewall rule (`nft`, `ufw`) or the cloud's security group.

### interview
If it works with curl on the server but not from outside, I check with ss which address the process listens on. 127.0.0.1 only accepts local connections, so I bind to 0.0.0.0 or the private address, and limit who may connect with a firewall. Behind a reverse proxy on the same host, I keep it on loopback on purpose.

### task
The program on `backup-1` must call the app directly at `http://10.0.0.10:3000/health`. It gets "connection refused", though the app works on `web-1`.

Change the app's settings so that it can be reached at that address. The site itself (`http://localhost/health`, through nginx) must still work.

The app reads `HOST` and `PORT` from its environment file, `/etc/shop-api/env`.

### hints
1. Look at which address the port is open on.
2. Nginx on this machine uses the loopback address, and backup-1 uses the other one. Which setting serves both?
3. A running process doesn't see a changed environment file.
