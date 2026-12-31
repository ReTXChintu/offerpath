---
id: project
title: "Project: a Node API, ready for production"
order: 17
minutes: 38
interviewWeight: 3
project: true
topics: [kubernetes, production readiness, deployment, probes, hpa, ingress, security context]
---

## concept
You take over `shop-api`. It has one manifest, written on a Friday: one pod, the tag `latest`, a password in clear text. In three steps you make it something you can release at noon without anyone noticing.

What you know about the app, also from its Dockerfile and its metrics:

| Fact | Value |
|---|---|
| Image and tag | `ghcr.io/acme/shop-api:2.0.0`; the next release is `2.1.0` |
| Listens on | port 3000, about 8 seconds after the start |
| Liveness, readiness | `/health/live` (the process answers), `/health/ready` (also checks the database) |
| Memory | about 180 MiB |
| CPU | about 100m on a normal day, for each of 3 pods |
| Runs as | `USER node`, which is user id **1000** |
| `SIGTERM` | handled well: it finishes open requests, then exits |
| Slowest request | 8 seconds |
| After a pod starts to stop | the network needs up to 4 seconds to stop sending it requests |

Each step starts with the solution of the one before.

## step sound-deployment
title: A sound Deployment
kind: code
lang: yaml
check: script
minutes: 12

### concept
A checklist for a Deployment you'd show in a review:

- a **fixed tag** (or a digest), never `latest`: otherwise you can't tell what runs, and a rollback has nothing to go back to;
- **more than one replica**;
- **readiness and liveness** probes on the right endpoints;
- **requests** for CPU and memory, and a memory **limit**;
- it doesn't run as root.

For the last one, `runAsNonRoot: true` makes the kubelet refuse a container that would run as root. It must be able to tell: the image says `USER node`, which is a **name**, and the kubelet only compares numbers. So give the number too:

```yaml
securityContext:            # of the pod, or of one container
  runAsNonRoot: true
  runAsUser: 1000
```

### interview
My checklist for a Deployment: a pinned image, at least two replicas, a readiness probe that includes the dependencies and a liveness probe that doesn't, CPU and memory requests with a memory limit, and a security context that runs as a non-root user without extra privileges. Then configuration outside the image, a disruption budget, and a graceful shutdown. Each point covers a failure I can name.

### task
Make the Deployment `shop-api` sound. Leave the variables for the next step.

1. The tag is `2.0.0`, and there are **3** replicas.
2. Readiness and liveness use the endpoints from the table. A database outage must restart nothing.
3. Memory: a request that covers the normal use, and a limit with at least 20% of room, at most 512Mi. CPU: a request of **100m**.
4. The pod can't run as root: `runAsNonRoot`, with the user id of the table.

### hints
1. Work through the numbered list and check after each point. The checks tell you which one is still open.
2. Which of the two endpoints asks the database? That one must not belong to the probe that restarts.
3. If the container isn't created at all, read its status: the kubelet says what it can't verify about the user.

## step settings-and-entrance
title: Settings, a password and a way in
kind: code
lang: yaml
check: script
minutes: 12

### concept
Now everything around the Deployment. Objects refer to each other **by name**, and nothing checks those names when you apply them, so a typing mistake shows only later:

- Ingress → **Service name and port**
- Service → **pod labels** and target port
- container → **ConfigMap and Secret names and keys**

When something doesn't answer, follow this chain from the outside to the inside.

### interview
Configuration goes into a ConfigMap, credentials into a Secret, and the container gets both as variables. A ClusterIP Service selects the pods by label, and an Ingress with TLS routes the public host to it. Those references are only names, so I check the result: does the Service have endpoints, and does the host answer.

### task
Add four objects, and connect them:

1. a ConfigMap `shop-api` with `LOG_LEVEL` and `PAGE_SIZE`;
2. a Secret `shop-api` with `DATABASE_URL`;
3. a Service `shop-api`, port **80** to the app's port;
4. an Ingress `shop-api` for `api.shop.example.com`, all paths, with the class `traefik` and TLS from the Secret `shop-api-tls` (that one exists already).

The Deployment keeps no values of its own: it loads the ConfigMap and the Secret.

### hints
1. Both sources can go into one list, which loads all their keys as variables.
2. The Secret can hold the connection string as plain text in the right field, and the API server encodes it.
3. The Ingress talks to the port of the Service, and the Service to the port of the container.

## step survive-the-day
title: Survive the day
kind: code
lang: yaml
check: script
minutes: 14

### concept
The last step is about change, because that is when things break:

- a **release**: never fewer ready pods than before, and no lost request. That needs `maxUnavailable: 0`, a preStop pause, and a grace period that covers the pause **and** the slowest request;
- the **lunchtime peak**: an HPA. Then `replicas` no longer belongs in the manifest;
- a **node upgrade**: a PodDisruptionBudget.

### interview
To make releases invisible I combine four things: a readiness probe, maxUnavailable 0, a preStop sleep so the load balancer learns about the closing pod before it stops accepting, and a grace period longer than that sleep plus the slowest request. An HPA handles load, with replicas left out of the manifest, and a PodDisruptionBudget keeps enough pods during node drains.

### task
Complete the set. The checks run a day: a release at lunchtime with traffic through the Ingress, a peak, and a node that is drained.

1. The rolling update loses no ready pod and adds at most **one**.
2. No request fails during a release, not even the slowest one (8 seconds).
3. An HPA `shop-api` keeps between **3** and **10** replicas, at **70%** CPU. Take `replicas` out of the Deployment.
4. A PodDisruptionBudget `shop-api` keeps at least **2** pods ready.

### hints
1. The first point is the strategy of the Deployment. The second needs two settings in the pod: one that delays the signal, and one that gives time.
2. The grace period must be longer than the pause and the slowest request together. The app itself needs no change.
3. The HPA and the budget are new objects. One points to the Deployment by its name, the other selects the pods by their label.
