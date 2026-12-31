---
id: resources
title: Requests, limits and what happens at them
order: 8
minutes: 17
interviewWeight: 3
topics: [kubernetes, requests, limits, oomkilled, cpu throttling, qos, resources]
---

## concept
Each container can say two things about CPU and about memory:

- **request**: what it needs. The **scheduler** adds up the requests and only uses a node with enough left. It never looks at the real use.
- **limit**: the most it may use. The **node** enforces it while the container runs.

CPU is counted in cores (`500m` is half a core), memory in bytes (`256Mi`). What happens at the limit is different for the two, and that is the interview question:

| At the limit | Consequence |
|---|---|
| **memory** | the container is **killed**: `OOMKilled`, exit code 137 |
| **CPU** | the container is **slowed down** (throttled); it is never killed for it |

## step oom
title: Exit code 137
kind: code
lang: yaml
check: script
minutes: 6

### concept
`kubectl describe pod` of a container that was killed for its memory says:

```
Last State:     Terminated
  Reason:       OOMKilled
  Exit Code:    137
```

137 is 128 + 9: the process got signal 9, `SIGKILL`. There is no error in the app's own log, because it had no chance to write one.

Two numbers need care:

- **The limit** must be above the normal peak, with some room. Measure first (`kubectl top pod`, or your metrics), then decide. If the use grows for ever, it's a leak: a higher limit only delays the kill.
- **The request** should be close to what the app really uses. A much smaller one lets the scheduler pack too many pods on a node. When that node runs out of memory, pods are evicted.

For memory, many teams set request and limit to the same value.

### interview
Exit code 137 with the reason OOMKilled means the container went over its memory limit and the kernel killed it. I compare the usage graph with the limit: if it is flat and just above, the limit is too low; if it climbs steadily, it's a leak and I fix that. For Node I also keep the heap size below the container limit. I set the memory request near real usage, because the scheduler trusts requests, not usage.

### task
The image service is restarted every few minutes. Its memory use grows to about **300 MiB** within a few seconds after the start and stays there.

Fix the memory numbers:

1. the containers are no longer killed, and there is at least 20% of room above the normal use;
2. the scheduler knows what the service really needs;
3. a limit stays: at most 512Mi, so that a leak can't take the whole node.

Leave the CPU request as it is.

### hints
1. Look at the output under the checks: what was the reason for the last end of the container?
2. The request tells the scheduler what is normally used. The limit is that value plus a margin, and may not be over what the task allows.

## step throttled
title: Slow, and nobody knows why
kind: code
lang: yaml
check: script
minutes: 6

### concept
A CPU limit is enforced in slices of 100 ms. With a limit of `200m` a container may use 20 ms of CPU per slice, and then **stands still** until the next one, even if the node has nothing else to do. The app doesn't crash. It just answers slowly, and sometimes so slowly that a probe times out and the liveness probe restarts it.

You see it in metrics (`container_cpu_cfs_throttled_periods_total`), not in the log or the events.

A CPU **request** works differently: it is a guaranteed share when the node is busy, and does no harm when it isn't. That is why many teams set CPU requests for everything, and **no CPU limit** for services that answer users. Memory is not like that: always limit it.

### interview
CPU limits throttle: the container gets its quota per 100 millisecond period and is paused when it's used up, even on an idle node. The symptom is high latency with no errors, sometimes with liveness probes timing out. I always set CPU requests, since they guarantee a share under pressure and the autoscaler needs them, and I usually leave out the CPU limit for latency-sensitive services, or set it well above the peak. Memory always gets a limit.

### task
At lunchtime the search service answers in **more than 200 ms** instead of 50, and its pods are restarted now and then. The nodes are almost idle. At that time each of its 2 pods needs about **450m** of CPU.

Change the CPU settings, so that it answers in under 100 ms with no restarts. The scheduler must also know what a pod really needs at lunchtime. Leave the memory as it is.

### hints
1. Compare the CPU limit with what a pod needs at lunchtime. What does the node do with the difference?
2. You may raise the limit well above the need, or leave it out. Which of the two numbers does the scheduler read?

## step qos
title: Who goes first?
kind: predict
minutes: 3
answer: 1

### concept
When a **node** runs out of memory, the kubelet evicts pods to save the rest. Kubernetes sorts pods into three **quality of service** classes from their requests and limits; you don't set the class yourself:

| Class | When |
|---|---|
| **Guaranteed** | every container has CPU and memory limits, and requests equal to them |
| **Burstable** | at least one request or limit, but not the above |
| **BestEffort** | no requests and no limits at all |

The kubelet first evicts pods that use **more than they requested**, sorted by priority and by how far they are over. BestEffort pods requested nothing, so they are always over: they go first. Guaranteed pods can't be over their request, so they go last.

### interview
The class follows from requests and limits: Guaranteed when they are equal for CPU and memory in every container, BestEffort when nothing is set, Burstable in between. Under memory pressure on the node, the kubelet evicts pods that exceed their requests first, so BestEffort goes first and Guaranteed last. For a database I'd use Guaranteed; for normal services Burstable with honest memory requests.

### task
A node is out of memory. Three pods run on it:

- `db`: memory request 2Gi, limit 2Gi, CPU request 1, limit 1; uses 1.9Gi;
- `report`: no requests and no limits; uses 600Mi;
- `api`: memory request 256Mi, limit 512Mi; uses 200Mi.

Which pod is evicted first?

### choices
1. `db`: it uses the most memory
2. `report`: it uses 600Mi and requested nothing
3. `api`: its limit is higher than its request
4. All three: the node restarts

### why
`report` is BestEffort: with a request of 0, everything it uses is over its request. `api` is Burstable but stays below its request, and `db` is Guaranteed. The size of the use alone doesn't decide. This is why "we'll add the requests later" is a bad plan for anything that matters.
