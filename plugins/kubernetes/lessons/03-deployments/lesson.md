---
id: deployments
title: Deployments and rolling updates
order: 3
minutes: 19
interviewWeight: 3
topics: [kubernetes, kubernetes deployments, replicasets, rolling updates, maxSurge, maxUnavailable]
---

## step from-pod
title: From a pod to a Deployment
kind: code
lang: yaml
check: script
minutes: 6

### concept
A **Deployment** says: keep N pods of this **template** running, and replace them carefully when the template changes.

It doesn't create pods itself. It creates a **ReplicaSet**, one per version of the template, and the ReplicaSet keeps the number of pods. That is why pod names look like `api-7d9c6b5f4-x2kvq`: Deployment, ReplicaSet, pod.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: hello
spec:
  replicas: 2
  selector:                    # which pods are mine?
    matchLabels: { app: hello }
  template:                    # what a new pod looks like
    metadata:
      labels: { app: hello }   # must match the selector
    spec:
      containers: [ … ]        # the same spec as in a Pod
```

The Deployment finds its pods by **labels**, so the selector must match the template's labels; the API server refuses it otherwise. The selector can't be changed later.

### interview
A Deployment manages stateless pods: it owns one ReplicaSet per version of the pod template, and the ReplicaSet keeps the number of replicas. Pods are linked by labels: the Deployment's selector has to match the labels in its template. If a pod dies, the ReplicaSet creates a new one; if I change the template, the Deployment creates a new ReplicaSet and moves over gradually.

### task
The API runs as a single bare pod. Turn it into a **Deployment** named `api` with **3 replicas**. Keep the image, the port and the label `app: api`.

The checks then delete a pod and pull the plug on a node, and count what is left.

### hints
1. The pod you have becomes the template: its metadata (only the labels) and its spec move there unchanged, two levels deeper.
2. Three things are new around it: the API version of Deployments, the number of replicas, and a selector.
3. If the message says the selector doesn't match, compare the labels under the selector with the labels under the template, letter by letter.

## step rolling-update
title: Update without losing capacity
kind: code
lang: yaml
check: script
minutes: 6

### concept
When you change the template (a new image, a new variable), the Deployment creates a new ReplicaSet and moves pods over in small steps. Two numbers set the pace:

| Field | Means | Default |
|---|---|---|
| `maxSurge` | how many pods **above** `replicas` may exist during the update | 25%, rounded **up** |
| `maxUnavailable` | how many pods **below** `replicas` may be missing | 25%, rounded **down** |

Both take a number or a percentage, and they can't both be 0: then nothing could ever move.

- `maxSurge: 1, maxUnavailable: 0`: start one new pod, wait until it is **ready**, stop an old one, repeat. You never have fewer pods than before, but the cluster needs room for one more.
- `maxSurge: 0, maxUnavailable: 1`: stop one first, then start one. It needs no extra room, and you run one pod short.

The other strategy, `Recreate`, stops all old pods first. That is downtime, for apps whose old and new version must never run together.

### interview
A rolling update replaces pods in steps controlled by maxSurge, how many extra pods may exist, and maxUnavailable, how many may be missing. For a service that needs its full capacity I set maxUnavailable to 0 and maxSurge to 1 or more, so an old pod only goes away once a new one is ready. That relies on a real readiness probe: without one, "ready" only means the process started.

### task
The orders service needs all of its 4 pods in the busy hours: with 3 it is too slow. The cluster has room for just **one** extra pod.

Set the rolling update so that during a release:

- at least **4** pods are ready at every moment;
- there are never more than **5** pods.

### hints
1. One of the two fields says how many ready pods you may lose, the other how many extra ones you may add.
2. The starter's percentages allow two pods to be missing and three to be added. Write plain numbers instead: they are easier to reason about with 4 replicas.

## step bad-release
title: A release that never becomes ready
kind: predict
minutes: 4
answer: 1

### concept
A rollout only goes on while the new pods become ready. If they don't, the Deployment **waits**: it doesn't stop more old pods than `maxUnavailable` allows, and it does **not** roll back by itself. After `progressDeadlineSeconds` (10 minutes by default) it only marks itself as failed.

You see it and undo it with:

- `kubectl rollout status deployment/api` waits for the end, and exits with an error after the deadline, which is how a pipeline notices;
- `kubectl rollout history deployment/api` lists the revisions: these are the old ReplicaSets, kept at 0 replicas (`revisionHistoryLimit`, 10 by default);
- `kubectl rollout undo deployment/api` goes back to the previous one.

An undo is another rolling update, to the old template. It doesn't undo a database migration.

### interview
If the new version never becomes ready, the rollout stalls with the old pods still serving; Kubernetes doesn't roll back on its own. The pipeline runs kubectl rollout status, which fails after the progress deadline, and then I run kubectl rollout undo or, with GitOps, revert the commit. The old ReplicaSets are kept as revisions, so going back is quick. Database changes must be backward compatible, because an undo doesn't touch them.

### task
A Deployment has `replicas: 4` with `maxSurge: 1` and `maxUnavailable: 0`, and a readiness probe. You release version 2, which crashes at its start because a variable is missing. You go for lunch. What do you find an hour later?

### choices
1. No pods at all: the old ones were replaced by crashing ones
2. 4 old pods serving traffic and 1 new pod in CrashLoopBackOff
3. 4 old pods serving traffic: Kubernetes rolled the release back by itself
4. 3 old pods and 2 new ones in CrashLoopBackOff

### why
One extra pod may exist, so one new pod was started. It never became ready, and no old pod may be missing, so nothing else moved. After ten minutes the Deployment reported that it exceeded its progress deadline, but the pods stay as they are until you fix the release or undo it. Users noticed nothing, which is the point of a readiness probe and `maxUnavailable: 0`.
