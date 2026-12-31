---
id: cluster
title: What a cluster does all day
order: 1
minutes: 14
interviewWeight: 3
topics: [kubernetes, k8s, control plane, desired state, reconciliation, etcd, kubelet]
---

## step this-lab
title: How this lab works
kind: read
minutes: 3

### concept
In this lab you write real Kubernetes manifests and watch what a cluster makes of them: pods start, probes fail, a rollout goes wrong, a node dies. Then you fix the manifest.

Be clear about what is real here:

- **Your YAML is checked for real.** It is read by a real YAML parser and checked against the official schemas of **Kubernetes 1.37**, so a misspelled field gets the same words you would see from `kubectl`, with the line in your editor.
- **The cluster is a model.** There is no Kubernetes on your computer and nothing to install. A small simulator runs the parts these lessons need: Deployments and rollouts, the scheduler, probes and restarts, Services, DNS and Ingress, autoscaling, volumes, Jobs, RBAC.
- **The apps are models too.** An image like `ghcr.io/acme/api:1.4.0` is a description: how long it takes to start, which paths answer, how much memory it uses, what it does on `SIGTERM`.
- **Time is virtual.** "Watch the rollout for ten minutes" takes no time, and the same manifest always gives the same result.

Under the checks you see what `kubectl` would print.

### Where the model simplifies
- **One of each**: no copies of the control plane, no leader election, no API versions other than the stable ones.
- **No jitter and no races**: probes run exactly on their period, and a change in a Service's endpoints reaches the network after exactly one second. On a real cluster these times vary.
- **The network always works**, and there are no network policies, service meshes or real certificates.
- **Memory grows in a straight line** to what the app needs. A CPU limit simply makes everything proportionally slower.
- **Missing kinds**: DaemonSets, custom resources and operators, node autoscaling, storage snapshots.

So this lab teaches how Kubernetes decides, and what to look at when it goes wrong. It is **not** experience of running a production cluster: in an interview, say you practised on a simulator, and never claim more. For the next step, `kind` or `minikube` gives you a real cluster on your own machine.

## step who-does-what
title: Who does what in a cluster
kind: predict
minutes: 4
answer: 2

### concept
A cluster is a set of machines, the **nodes**, and a **control plane** that decides what runs on them.

| Part | What it does |
|---|---|
| **API server** | the only door: `kubectl`, controllers and nodes all talk to it, and only to it |
| **etcd** | the database behind it: every object you ever applied |
| **scheduler** | picks a node for each new pod |
| **controllers** | loops that compare what you asked for with what is there, and act on the difference |
| **kubelet** (on every node) | starts the containers of the pods given to its node, runs the probes, reports back |
| **kube-proxy** (on every node) | keeps the network rules that make a Service's address work |

Nobody gives orders to anybody. You write an object ("3 copies of this"), it is stored, and each part watches the API server for objects that concern it.

### interview
A cluster has a control plane and worker nodes. The API server is the only entry point and stores everything in etcd; controllers watch it and work on the difference between the desired and the actual state; the scheduler assigns pods to nodes; and on each node the kubelet runs the containers and reports their health. You declare what you want, and the parts converge on it.

### task
You apply a Deployment with 3 replicas. Which part finally **starts the containers** on a machine?

### choices
1. The API server, as soon as it has saved the Deployment
2. The scheduler, after choosing the nodes
3. The kubelet on each chosen node
4. The Deployment controller

### why
The Deployment controller creates a ReplicaSet, the ReplicaSet controller creates 3 pod objects, the scheduler writes a node name into each, and only then the kubelet of that node sees "a pod for me" and starts its containers. Each part does one small job and writes the result back to the API server.

## step reconcile
title: Write a controller's loop
kind: code
lang: javascript
check: script
minutes: 7

### concept
You **declare** the state you want; you don't send commands. A controller then runs the same loop for ever:

1. read the **desired** state (3 replicas);
2. read the **actual** state (2 pods are running);
3. do what closes the gap (create 1), and start again.

This is **reconciliation**. The loop looks at the state, not at events ("a pod was deleted"). So it doesn't matter if it missed something, was down for a minute, or runs twice: the next round sees the same gap and closes it. When there is no gap it does nothing.

### interview
Kubernetes is declarative: I describe the desired state and controllers reconcile towards it in a loop. They compare desired with actual state rather than react to single events, so the loop is idempotent and self-healing: if a pod dies, a node disappears or the controller itself restarts, the next pass sees the difference and corrects it.

### task
Write `reconcile({ desired, pods })`, the heart of a ReplicaSet controller. Each pod is `{ name, status, createdAt }`, where `status` is `'Pending'`, `'Running'`, `'Terminating'` or `'Failed'`. Return `{ create, remove }`:

- `create`: how many pods to start (a number);
- `remove`: the names of the pods to delete (a list).

Rules:

1. pods that are `Terminating` or `Failed` don't count: they are on their way out or dead;
2. too few pods: create exactly the missing ones. A `Pending` pod counts, or every pass would create more while the first ones start;
3. too many: remove the surplus, the **newest** first (highest `createdAt`);
4. exactly right: do nothing. Don't change the list you were given.

### hints
1. Start by keeping only the pods that count. Everything else follows from the difference between two numbers.
2. The difference tells you which case you are in: positive means missing pods, negative means a surplus, zero means an empty answer.
3. For the surplus, sort a copy of the counted pods by age with the newest first, and take as many names from the front as there are too many.
