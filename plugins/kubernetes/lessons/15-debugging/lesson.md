---
id: debugging
title: Reading what the cluster tells you
order: 15
minutes: 22
interviewWeight: 3
topics: [kubernetes, debugging, crashloopbackoff, imagepullbackoff, pending, kubectl, events, logs, troubleshooting]
---

## concept
The status of a pod already tells you where to look:

| Status | It got as far as… | Look at |
|---|---|---|
| `Pending` | no node yet | events: `kubectl describe pod` |
| `ContainerCreating` | a node, but no volume or network yet | events |
| `ErrImagePull`, `ImagePullBackOff` | the image can't be fetched | events: name, tag, registry login |
| `CreateContainerConfigError` | a ConfigMap, Secret or key is missing | events |
| `CrashLoopBackOff` | it starts and ends, again and again | **logs of the last run**: `kubectl logs POD --previous` |
| `Running`, but `0/1` | it runs and isn't ready | the readiness probe, in the events |
| `Running` and `1/1` | the pod is fine | go on with the Service: endpoints, ports |

Rule of thumb: before the container has started, read the **events**; after that, the **logs**.

## step crash-loop
title: CrashLoopBackOff
kind: code
lang: yaml
check: script
minutes: 6

### concept
`CrashLoopBackOff` is not the error. It means: the container ended again, and Kubernetes waits longer and longer before the next start (10 s, 20 s, 40 s, up to 5 minutes). The reason is in two places:

- `kubectl describe pod`: under `Last State`, the **exit code**: 1 is usually an error of the app itself, 137 was killed (check for `OOMKilled`), 127 means that the command wasn't found;
- `kubectl logs POD --previous`: what the **last** run wrote before it ended. Without `--previous` you may see only the new, still empty one.

If there are no logs at all, look at the command: `command` in the manifest replaces the image's `ENTRYPOINT`, and `args` its `CMD`.

### interview
CrashLoopBackOff only says that the container keeps ending and Kubernetes is backing off. I look at the exit code in describe and at the logs of the previous container. Exit code 1 with a stack trace is the application: a missing variable or an unreachable dependency. 137 with OOMKilled is memory. If it runs and is then killed at a regular interval, I check the liveness probe.

### task
After "only a small clean-up of the YAML", the notifications service is in `CrashLoopBackOff`. The image `ghcr.io/acme/notifications:1.6.0` is fine: it runs in staging. The app is started with `node dist/server.js`.

Check the manifest, read the log under the checks, and fix what it says. There is **more than one** mistake, and each shows only after the one before is gone. Keep the values in the ConfigMap.

### hints
1. The log names a file that doesn't exist. Compare it with the start command in the task.
2. The next message names a variable that the app misses. Look at how the ConfigMap spells it, and remember that every key becomes a variable with exactly that name.

## step pull-error
title: ImagePullBackOff
kind: predict
minutes: 3
answer: 2

### concept
The kubelet couldn't fetch the image, and tries again with growing pauses. The events say why:

- `not found`: a typing mistake in the name, or a tag that was never pushed;
- `401 Unauthorized`, `denied`: the registry is private, and the pod has no `imagePullSecrets` (or the Secret is in another namespace);
- `no match for platform`: the image was built for another processor, for example on an Apple laptop for amd64 nodes;
- a timeout: the node can't reach the registry.

### interview
ImagePullBackOff means the node can't get the image, so the container never started and there are no logs. The events give the reason: not found means a wrong name or tag, unauthorized means a missing or wrong pull secret in that namespace, and a platform error means the image was built for another architecture. To avoid it, the pipeline deploys exactly the tag or digest it has just pushed.

### task
A new pod is in `ImagePullBackOff`. `kubectl describe pod` shows:

```
Events:
  Type     Reason   Age                From     Message
  ----     ------   ----               ----     -------
  Normal   Pulling  25s (x3 over 72s)  kubelet  Pulling image "ghcr.io/acme/billing:2.4.1"
  Warning  Failed   24s (x3 over 71s)  kubelet  Failed to pull image "ghcr.io/acme/billing:2.4.1": failed to authorize: failed to fetch anonymous token: unexpected status from GET request: 401 Unauthorized
  Warning  Failed   24s (x3 over 71s)  kubelet  Error: ErrImagePull
```

The same image runs in another namespace. What is the most likely reason?

### choices
1. The tag 2.4.1 was never pushed
2. The node has too little memory for the image
3. This namespace has no pull Secret for the registry, or the pod doesn't name it
4. The app crashes at its start, so look at its logs

### why
"Anonymous token" and `401` say that the node asked **without** a login. The image exists, since it runs elsewhere. Secrets belong to one namespace, so the pull Secret has to be created in this one too, and named in the pod's `imagePullSecrets` or in its service account. There are no logs to read: no container has ever started.

## step stuck-release
title: The release that is stuck
kind: code
lang: yaml
check: script
minutes: 7

### concept
Work through a broken release from the inside out: **pod status, then events, then logs, then the Service**. Fix one thing, look again. Changing three things at once leaves you not knowing which one it was.

```
kubectl get pods                       # which status?
kubectl describe pod POD               # events, exit codes, probes
kubectl logs POD --previous            # what did the last run say?
kubectl get endpointslices             # does the Service have pods?
kubectl get events --sort-by=.lastTimestamp
```

For a pod that runs but doesn't answer, `kubectl port-forward pod/POD 8080:3000` talks to it directly, past the Service. `kubectl debug` adds a container with tools to a pod whose image has none.

### interview
I go from the inside out. The pod's status tells me the phase it is stuck in; the events explain everything before the container starts; the previous logs explain crashes. If the pods are ready, I check the Service's endpoints and the target port, and then the Ingress. I change one thing at a time, and if users are affected I roll back first and look for the cause afterwards.

### task
The `invoices` service was released an hour ago, and `http://invoices` has never answered. You find **four** mistakes in this manifest, one after the other. The facts:

- the registry has the tags `4.0.0`, `4.0.1` and `4.1.0`; you want **4.1.0**;
- the app listens on port **3000** and answers its readiness check at `/health/ready`;
- the nodes have 2 CPUs and 4Gi of memory each; the app needs **200m** of CPU and **256Mi** of memory;
- callers use the Service on port **80**.

### hints
1. Check, read the status and the events under the checks, fix that one thing, and check again.
2. Three of the mistakes are about the pod and show in its events. When the pods are ready and nothing answers, the fourth is in the Service.
3. For the CPU, compare the units. How much CPU is a plain number, without a letter behind it?

## step explain-debugging
title: Say it in your own words
kind: explain
minutes: 3
prompt: "You deploy a new version and the pod doesn't become ready. Walk me through how you find the reason."
keyPoints: [start with the status of the pod because it shows the phase it is stuck in, Pending means scheduling: read the events for requests or taints or volumes, ImagePullBackOff means name or tag or registry login, CrashLoopBackOff means read the logs of the previous container and the exit code, 137 with OOMKilled means the memory limit, Running but not ready means the readiness probe: path or port or a dependency, when the pods are ready check the endpoints and the target port of the Service, if users are affected roll back first and look for the cause afterwards]

### concept
This is the most common practical Kubernetes question. Structure matters more than detail: go **status, events, logs, Service**, and say what each possible finding would mean.

### interview
I start with the pod's status, because it tells me the phase. Pending: I read the events for resources, taints or volumes. An image error: name, tag or registry login. CrashLoopBackOff: the exit code and the previous logs. Running but not ready: the readiness probe. If the pods are ready, I check the Service's endpoints and target port. When users are affected, I roll back first.
