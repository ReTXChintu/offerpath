---
id: pods
title: Pods, and why you rarely create one
order: 2
minutes: 16
interviewWeight: 3
topics: [kubernetes, pods, containers, sidecar, init containers, manifest]
---

## step first-pod
title: Read kubectl's complaints
kind: code
lang: yaml
check: script
minutes: 6

### concept
A **pod** is the smallest thing Kubernetes runs: one container, or a few that must live together. The containers of a pod share one IP address (they reach each other on `localhost`), can share volumes, and are always on the same node.

Every manifest has the same four parts:

```yaml
apiVersion: v1        # which API the kind belongs to
kind: Pod             # what it is
metadata:             # its name, and labels to find it by
  name: hello
  labels: { app: hello }
spec:                 # what you want
  containers:
    - name: hello
      image: ghcr.io/acme/hello:1.0.0
      ports: [{ containerPort: 8080 }]
      env: [{ name: LOG_LEVEL, value: info }]
```

- Pods, Services, ConfigMaps and Secrets are in `v1`; Deployments and StatefulSets in `apps/v1`; Jobs in `batch/v1`.
- `containers` is a **list**: each one starts with a dash.
- Environment values are **strings**. YAML reads an unquoted `3000` as a number and `true` as a boolean, and the API server refuses both. Put quotes around them.
- `containerPort` only documents the port. It doesn't open anything.

### interview
A pod is the unit of scheduling: one or more containers that share a network address and volumes and run on the same node. Most pods have one app container; a second one is a helper, like a proxy or a log shipper. Pods are disposable, so I almost never create one directly: a Deployment, StatefulSet or Job creates them from a template and replaces them.

### task
This pod has **three mistakes**. Check it, read what `kubectl` says, fix it, and check again until the pod runs:

- the image is `ghcr.io/acme/api:1.4.0`, and it listens on port **3000**;
- the app needs the variable `PORT` with the value 3000;
- keep the name `api` and the label `app: api`.

### hints
1. Fix one message at a time: the API server stops at the first kind of problem it meets, so new messages may appear after a fix.
2. The first message is about where the kind Pod lives. The concept lists which kinds are in which API version.
3. An unknown field usually is a typing mistake, and the message suggests the right name. A value that "cannot unmarshal" has the wrong type: look at how YAML reads it.

## step init-container
title: Run the migration first
kind: code
lang: yaml
check: script
minutes: 6

### concept
**Init containers** run before the app's containers: one after the other, and each must finish with exit code 0. Until then the app doesn't start. If one fails, it is tried again.

They suit work that must be done first: wait for something, fetch a file, prepare a volume. They are listed under `initContainers` and look like normal containers, often with another `command`.

To share a file, both containers mount the same **volume**. An `emptyDir` volume is an empty folder that lives as long as the pod:

```yaml
spec:
  volumes:
    - name: work
      emptyDir: {}
  initContainers:
    - name: fetch
      image: ghcr.io/acme/fetcher:2
      volumeMounts: [{ name: work, mountPath: /out }]
```

A **sidecar** is a helper that runs all the time next to the app. Since Kubernetes 1.33 that is an init container with `restartPolicy: Always`: it starts before the app and stops after it.

### interview
Init containers run one by one to completion before the app containers start, so I use them for setup the app depends on. A sidecar runs beside the app for the pod's whole life, for example a proxy; declaring it as an init container with restartPolicy Always guarantees it starts before the app and stops after it. I'd be careful with database migrations in an init container: with several replicas every pod runs it, so a Job in the release is cleaner.

### task
The app serves a product catalogue from the file `/data/catalogue.json`. Another image, `ghcr.io/acme/catalogue-export:3`, writes that file to `/export/catalogue.json` and exits. Now the app crashes, because nothing runs the export.

Change the pod `shop` so that:

1. an init container named `export` runs the export image before the app starts;
2. both share an `emptyDir` volume: the export writes into it, and the app reads the file at `/data/catalogue.json`.

### hints
1. You need three additions: a volume in the pod's spec, the init container that mounts it, and a mount in the app's container.
2. The two containers may mount the same volume at different folders. Each one uses the path its own program expects.

## step pod-gone
title: The node goes down
kind: predict
minutes: 3
answer: 1

### concept
A pod is tied to **one node for life**. It never moves. If its container crashes, the kubelet on that node starts it again. If the pod is deleted or its node dies, only something that **owns** the pod can create another one, with a new name and a new address, on some other node.

That owner is a controller: a Deployment (through a ReplicaSet), a StatefulSet, a Job. A pod you created yourself has no owner.

### interview
The kubelet restarts a crashed container on the same node, but nothing brings back a bare pod whose node is gone. That is why I always use a controller: it notices the missing pod and creates a replacement somewhere else. The replacement is a new pod with a new name and IP, so nothing may depend on a pod's identity.

### task
Someone runs the company's status page as a bare Pod, applied with `kubectl apply -f pod.yaml`. One night the machine it runs on dies for good. What happens to the status page?

### choices
1. The scheduler moves the pod to another node within a minute
2. The pod is gone, and stays gone until a person applies it again
3. The kubelet restarts it as soon as it notices the crash
4. The API server applies the saved manifest again

### why
The kubelet that could restart it died with the node, and the scheduler only places **new** pods. After a few minutes the pod is marked for deletion, but nobody owns it, so nobody creates another. With a Deployment of even one replica, the ReplicaSet controller would see "0 of 1" and create a new pod on a healthy node.
