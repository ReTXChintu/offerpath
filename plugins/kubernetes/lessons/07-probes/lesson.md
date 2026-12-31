---
id: probes
title: Probes, and what each failure does
order: 7
minutes: 21
interviewWeight: 3
topics: [kubernetes, probes, liveness, readiness, startup probe, health checks]
---

## concept
Kubernetes only knows that your process runs, not that it works. **Probes** tell it. The kubelet asks the container again and again, and each kind of probe has its own consequence:

| Probe | The question | When it fails |
|---|---|---|
| **readiness** | can this pod take requests **now**? | the pod is taken out of its Services; nothing restarts |
| **liveness** | is this process stuck for good? | the container is **restarted** |
| **startup** | has it finished starting? | until it passes, the other two wait; if it never passes, restart |

## step readiness
title: Errors on every release
kind: code
lang: yaml
check: script
minutes: 6

### concept
Without a readiness probe a pod counts as ready as soon as its process **starts**. A Node API needs a few seconds more: load modules, connect to the database, listen on the port. In that gap the Service already sends requests, and they are refused. A rolling update makes it worse: it stops an old pod because the new one "is ready".

```yaml
readinessProbe:
  httpGet:
    path: /health/ready
    port: 8080
  periodSeconds: 5       # ask every 5 s (default 10)
  timeoutSeconds: 1      # an answer must come within 1 s (default 1)
  failureThreshold: 3    # 3 failures in a row: not ready (default 3)
```

A status from 200 to 399 is a pass. The probe runs for the pod's **whole life**, not only at the start. So the endpoint should answer "can I serve requests right now?", including what every request needs, such as the database.

### interview
The readiness probe decides whether a pod gets traffic. Without it a pod receives requests as soon as the process starts, before the server listens, so every rollout causes a few errors. My readiness endpoint returns 200 once the app listens and its essential dependencies answer. When it fails, the pod leaves the Service's endpoints and comes back by itself; nothing is restarted.

### task
Every release of the orders API causes a burst of *connection refused*. The app needs about 5 seconds to start. It has an endpoint for this: `GET /health/ready` on port **3000** answers 200 when the app can work.

Add a readiness probe, so that a release loses **no** request.

### hints
1. The probe belongs to the container, next to its image and ports.
2. It needs the path and the port of the endpoint. The defaults are fine for the rest, but a shorter period makes releases faster.

## step liveness
title: A database outage that restarts everything
kind: code
lang: yaml
check: script
minutes: 6

### concept
A liveness probe has one job: find a process that will **never** recover by itself, for example one stuck in an endless loop. A restart must be able to fix what the probe checks.

A restart can't fix a database that is down. If the liveness probe asks about the database, a short outage restarts **every** pod, again and again, with growing pauses (`CrashLoopBackOff`). When the database is back, your app isn't.

So there are two endpoints:

- **live**: "my event loop still answers". No dependencies.
- **ready**: "I can serve requests", with the dependencies.

If in doubt, have no liveness probe at all: a process that crashes is restarted anyway.

### interview
Liveness must only check the process itself, because its consequence is a restart. If it checks the database, an outage turns into a restart storm across all pods, and recovery takes longer. Dependencies belong in readiness, which only pauses traffic. I keep the liveness endpoint trivial, with a generous threshold, so that a short pause or a garbage collection doesn't kill a healthy pod.

### task
Both probes of the payments API use `/health`, which checks the database. Last night the database was away for five minutes, and all pods were restarted several times.

The app also has these endpoints on port 3000:

- `/health/live`: answers 200 while the process is able to answer;
- `/health/ready`: answers 200 when the database answers too.

Fix the probes, so that:

1. a database outage takes the pods out of the Service, and restarts **none**;
2. a process that hangs is still restarted.

### hints
1. Which of the two questions can a restart fix? Give that endpoint to the probe that restarts.
2. Removing the liveness probe solves the first point, but not the second.

## step slow-start
title: Killed before it was up
kind: code
lang: yaml
check: script
minutes: 6

### concept
Some apps start slowly: they warm a cache or run a check of their data. If the liveness probe gives up before that, the kubelet kills the container in the middle of its start, and it begins again, for ever.

A long `initialDelaySeconds` is a guess: too short on a bad day, and on a good day it leaves a hung process alone for minutes. A **startup probe** is the right tool. Until it passes for the first time, liveness and readiness don't run. After that it never runs again.

```yaml
startupProbe:
  httpGet: { path: /started, port: 8080 }
  periodSeconds: 5
  failureThreshold: 24     # up to 24 × 5 = 120 seconds to start
```

`periodSeconds × failureThreshold` is the longest start you allow. An app that starts faster goes on at once.

### interview
For slow starters I use a startup probe with a high failure threshold: period times threshold is the maximum start time. It holds back the liveness and readiness probes until the app is up, so the liveness probe can stay strict afterwards. That is better than a big initialDelaySeconds, which is wrong on both sides: too short on a slow day, and it delays detection on every normal day.

### task
The search service loads its index at the start. That usually takes 10 seconds, but up to **90** seconds after a big import. Its liveness probe kills it before that.

Allow a slow start of up to **2 minutes**, without making the liveness probe slower afterwards: a hung process must still be restarted within about 30 seconds, also in a pod that started fast. The endpoint is `/health/live`, port 3000.

### hints
1. Leave the liveness probe as it is. What you need is a third probe that only covers the start.
2. Two of its numbers multiplied give the time allowed for starting. Choose them so that the product is at least 120 seconds.

## step explain-probes
title: Say it in your own words
kind: explain
minutes: 3
prompt: "What is the difference between a liveness and a readiness probe, and what goes wrong when both use the same endpoint that checks the database?"
keyPoints: [readiness decides about traffic: a failing pod leaves the endpoints of the Service and nothing restarts, liveness decides about restarts: a failing container is killed and started again, a database check in liveness restarts every pod during an outage and a restart can't fix the database, the restarts add cold starts and back-off so recovery takes longer, liveness checks only the process itself and dependencies belong in readiness, a startup probe covers slow starts so that liveness can stay strict]

### concept
You will be asked this one. A good answer has three parts: what each probe **decides**, one example of what goes wrong, and what you would do instead. Say it aloud, or type it.

### interview
Readiness decides about traffic, liveness about restarts. If both check the database, an outage restarts every pod again and again although nothing is wrong with them, and when the database returns the pods are still in back-off. So liveness only checks the process itself, readiness checks what a request needs, and slow starters get a startup probe.
