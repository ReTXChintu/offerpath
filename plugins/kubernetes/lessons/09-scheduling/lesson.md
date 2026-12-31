---
id: scheduling
title: Where pods run, and why some don't
order: 9
minutes: 19
interviewWeight: 2
topics: [kubernetes, scheduler, node selector, taints, tolerations, affinity, topology spread, pod disruption budget, pending]
---

## concept
For each new pod the **scheduler** does two things: it **filters** the nodes that can't take it, and **scores** the rest. If no node passes, the pod stays `Pending`, and the reason is an event on the pod:

```
0/3 nodes are available: 1 node(s) had untolerated taint(s), 2 Insufficient cpu.
```

Read it as a list: every node is counted with the reason it was refused.

## step pending
title: Pending for an hour
kind: code
lang: yaml
check: script
minutes: 5

### concept
The usual reasons for `Pending`:

| Message | Meaning |
|---|---|
| `Insufficient cpu` / `memory` | the **requests** don't fit into what the other pods' requests left over. Real use doesn't matter |
| `didn't match Pod's node affinity/selector` | the pod asks for a node label that this node doesn't have |
| `untolerated taint(s)` | the node keeps this pod away |
| `unbound immediate PersistentVolumeClaims` | its disk isn't there yet |

A **node selector** is the simplest way to ask for certain nodes: `nodeSelector: { size: big }` only accepts nodes with that label. `kubectl get nodes --show-labels` shows what exists.

### interview
When a pod is Pending I read the FailedScheduling event with kubectl describe pod. It counts the nodes per reason: not enough CPU or memory by requests, a node selector or affinity that matches nothing, taints without a toleration, or an unbound volume claim. Then I decide whether the pod asks for too much or the cluster is too small. A Pending pod has no logs, because it never started.

### task
The `reports` pods are Pending since the last change. The event says:

```
0/3 nodes are available: 3 node(s) didn't match Pod's node affinity/selector.
```

The three nodes have 2 CPUs each. Two of them have the label `disk: ssd`, and the app must run on those. Each pod needs about **400m** of CPU.

Get both pods running.

### hints
1. The event is about the selector. Compare it with the label of the nodes, the key and the value.
2. After that another reason may appear. How much CPU does each pod ask for, and in which unit is the number written?

## step taints
title: Keep others off, and get on
kind: code
lang: yaml
check: script
minutes: 6

### concept
A label on a node attracts nobody and keeps nobody away. Two different tools do that:

- A **taint** is on the **node** and keeps pods **away**: `kubectl taint nodes gpu-1 dedicated=gpu:NoSchedule`.
- A **toleration** is on the **pod** and says "that taint doesn't stop me". It is a permission, **not** a wish: the pod may still run anywhere else.
- A **node selector** or **node affinity** is on the **pod** and says "only there".

So for dedicated nodes you need **both**: the toleration to be allowed on, and the selector to not run elsewhere.

```yaml
tolerations:
  - key: team
    operator: Equal
    value: data
    effect: NoSchedule
```

The effects: `NoSchedule` stops new pods, `PreferNoSchedule` is a soft version, `NoExecute` also evicts pods that already run there.

### interview
Taints keep pods off a node; a toleration lets a pod ignore a taint, but doesn't attract it. To dedicate nodes, for example with GPUs, I taint them so that nothing else lands there, and give the GPU workload both the toleration and a node selector or affinity for the node's label. With only a toleration the pod may end up on a normal node; with only a selector it stays Pending.

### task
The node `gpu-1` has a graphics card. It carries the label `hardware: gpu` and the taint `dedicated=gpu:NoSchedule`, so that normal pods stay away.

Make the `trainer` pod run **on that node, and only there**. Tolerate that one taint, not every taint.

### hints
1. The pod needs two additions: one that lets it onto the node, and one that keeps it off the others.
2. The toleration repeats the three parts of the taint: key, value and effect.
3. The other addition is about a label of the node, not about its taint.

## step spread
title: Three copies on one machine
kind: code
lang: yaml
check: script
minutes: 6

### concept
Three replicas don't help when all three are on the node, or in the zone, that fails. Two tools for two kinds of trouble:

**Topology spread constraints** place pods evenly over nodes or zones:

```yaml
topologySpreadConstraints:
  - maxSkew: 1                               # at most 1 pod more than the emptiest zone
    topologyKey: topology.kubernetes.io/zone # a label of the nodes
    whenUnsatisfiable: DoNotSchedule         # or ScheduleAnyway: try, but don't insist
    labelSelector: { matchLabels: { app: hello } }
```

(Pod anti-affinity can do it too: "never next to a pod like me", at most one per node.)

A **PodDisruptionBudget** protects against **planned** work: draining a node for an upgrade, or the autoscaler removing it. It says how many pods must stay:

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata: { name: hello }
spec:
  minAvailable: 1            # or maxUnavailable
  selector: { matchLabels: { app: hello } }
```

`kubectl drain` then waits when an eviction would break the budget. A budget that never allows one, such as `minAvailable: 3` with 3 replicas, blocks every upgrade. It can't help when a node simply dies.

### interview
For high availability I spread replicas over zones with topology spread constraints, so one zone failing takes only a part of them. A PodDisruptionBudget covers voluntary disruptions: during a node drain the eviction API refuses to go below the budget. It doesn't cover crashes, and it must leave room for at least one eviction, or node upgrades hang.

### task
The checkout API has 3 replicas. The cluster has three zones, given by the node label `topology.kubernetes.io/zone`.

1. Spread the pods, so that every zone has exactly **one**. Without it, the scheduler has put them where most room was.
2. Add a PodDisruptionBudget named `checkout`: at least **2** pods stay ready during planned work, and a node can still be drained.

### hints
1. The constraint goes into the pod's spec, beside the containers. Its selector must match these pods' own labels.
2. A soft constraint is only a wish. Which setting makes it a rule?
3. The budget is a separate object. With 3 replicas and 2 that must stay, how many may leave at a time?
