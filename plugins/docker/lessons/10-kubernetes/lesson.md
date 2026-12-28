---
id: kubernetes
title: Kubernetes basics
order: 10
minutes: 14
interviewWeight: 2
topics: [kubernetes, k8s, pods, deployments, services, ingress, probes, hpa, rolling updates]
---

## concept
Docker runs containers on one machine. **Kubernetes** runs them on a **cluster** of machines and keeps them in the state you describe: you write YAML that says "3 copies of this image, reachable on this name", and Kubernetes starts, moves and restarts containers until reality matches. You don't need to run a cluster for most full-stack interviews, but you should know the words and the two probes.

## step k8s-objects
title: The objects you will be asked about
kind: read
minutes: 6

### concept
| Object | What it is |
|---|---|
| **Pod** | the smallest unit: one or more containers that share a network address and volumes. Pods are disposable: they are replaced, not repaired |
| **Deployment** | "keep N pods of this template running". It owns a **ReplicaSet**, and changing the image starts a **rolling update** |
| **Service** | a stable name and virtual IP in front of a changing set of pods, found by **labels**. `ClusterIP` (inside the cluster, the default), `NodePort`, `LoadBalancer` (a cloud load balancer) |
| **Ingress** | HTTP routing from outside: hosts and paths to Services, plus TLS. (The newer **Gateway API** does the same with more features) |
| **ConfigMap** / **Secret** | settings and secrets given to pods as environment variables or files. A Secret is only **base64**-encoded: protect it with access rules and encryption at rest |
| **Namespace** | a folder for objects, for teams or environments |

A Deployment with probes and limits:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: api }
spec:
  replicas: 3
  selector: { matchLabels: { app: api } }
  strategy:
    rollingUpdate: { maxSurge: 1, maxUnavailable: 0 }
  template:
    metadata: { labels: { app: api } }
    spec:
      containers:
        - name: api
          image: ghcr.io/me/api:3f9c2e1
          ports: [{ containerPort: 3000 }]
          resources:
            requests: { cpu: 100m, memory: 128Mi }
            limits: { memory: 256Mi }
          readinessProbe:
            httpGet: { path: /health/ready, port: 3000 }
            periodSeconds: 5
          livenessProbe:
            httpGet: { path: /health/live, port: 3000 }
            periodSeconds: 10
            failureThreshold: 3
```

**Probes** (Docker's `HEALTHCHECK` is ignored here):

- **readiness**: "can this pod take traffic now?" Failing removes the pod from the Service's endpoints. Check that the app **and what it needs to serve requests** are ready.
- **liveness**: "is this process stuck?" Failing **restarts** the container. Keep it cheap and about the process itself, **never** about the database.
- **startup**: for slow starters; liveness and readiness wait until it passes.

**Rolling update**: with `maxUnavailable: 0` and `maxSurge: 1`, Kubernetes starts one new pod, waits until it is **ready**, then stops an old one, and so on, so no traffic is lost. `kubectl rollout undo deployment/api` goes back.

**Graceful shutdown**: a stopping pod gets `SIGTERM`, then `SIGKILL` after `terminationGracePeriodSeconds` (30 s by default). Your app should stop taking new requests and finish the open ones in that time (the exec form and tini from lesson 1 matter here).

**Resources**: `requests` is what the scheduler reserves; `limits` is the ceiling. Over the memory limit, the container is killed (**OOMKilled**); over the CPU limit, it is slowed down.

**HorizontalPodAutoscaler (HPA)**: changes `replicas` between a min and a max to keep a metric, usually average CPU use **as a share of the request**, near a target (for example 70%). It needs CPU requests set and the metrics server.

### interview
A Deployment keeps a number of identical pods running and replaces them with a rolling update when the image changes; a Service gives those pods one stable name and load-balances across the ready ones; an Ingress routes outside HTTP traffic to Services. I give every container resource requests and limits, a readiness probe so it only gets traffic when it can serve it, and a cheap liveness probe that restarts it only when the process is stuck. An HPA scales the replicas on CPU, and the app handles SIGTERM to drain requests before it stops.

## step readiness-fails
title: The database goes down
kind: predict
minutes: 3
answer: 2

### concept
Readiness and liveness answer different questions, so failing them does different things: readiness controls **traffic**, liveness controls **restarts**.

### interview
When a readiness probe fails, Kubernetes takes the pod out of the Service's endpoints so it gets no new requests, but it doesn't restart it; when the probe passes again, the pod gets traffic again. A failing liveness probe is what restarts a container.

### task
An API Deployment has 3 pods. Their **readiness** probe calls `/health/ready`, which checks the database connection. Their **liveness** probe calls `/health/live`, which only answers "ok". The database is down for one minute. What does Kubernetes do?

### choices
1. Restarts the 3 pods, again and again, until the database is back
2. Nothing: probes only matter while a pod starts
3. Takes the 3 pods out of the Service, so requests get no pod, and puts them back when the database returns, with no restarts
4. Deletes the Deployment

### why
A failed readiness probe only removes the pod from the Service's endpoints; the container keeps running. The liveness probe still passes, so nothing restarts. When the database is back, readiness passes and the pods get traffic again. During that minute callers get errors from the Service (no ready pods), which is better than requests hanging on a dead connection.

## step liveness-trap
title: A liveness probe that checks the database
kind: predict
minutes: 3
answer: 0

### concept
A liveness probe should fail only when **restarting this container** would fix the problem. A restart cannot fix a database that is down, a slow downstream API or a full queue.

### interview
I keep liveness probes about the process itself, because a liveness probe that depends on the database turns a short database outage into every pod restarting at once, which makes recovery slower. Dependencies belong in the readiness probe, with timeouts and thresholds that tolerate short blips.

### task
Now someone moves the database check into the **liveness** probe (`failureThreshold: 3`, every 10 seconds), "to be safe". The database is down for five minutes. What happens?

### choices
1. Every pod is restarted about every 30 seconds, again and again. When the database returns, the pods are busy restarting and some wait in CrashLoopBackOff, so recovery is slower
2. The pods stay up and only stop taking traffic
3. Kubernetes starts a new database
4. Only one pod is restarted, the others wait

### why
Each pod fails three liveness checks in a row (about 30 seconds) and is restarted, again and again. The restarts can't fix the database; they only add cold starts, and after repeated restarts Kubernetes waits longer and longer before the next one (CrashLoopBackOff). So when the database comes back, the pods are not ready to serve. Keep the database check in readiness.
