---
id: stateful
title: StatefulSets, volumes and claims
order: 11
minutes: 14
interviewWeight: 2
topics: [kubernetes, statefulset, persistent volume, persistent volume claim, storage class, headless service]
---

## step statefulset
title: A database that keeps its data
kind: code
lang: yaml
check: script
minutes: 8

### concept
A container's own files are gone when it restarts. For data that must stay:

- a **PersistentVolumeClaim** (PVC) asks for a disk: how big, and how it may be used;
- a **StorageClass** creates a matching **PersistentVolume** (the disk itself) on demand;
- the pod mounts the claim like any other volume.

`ReadWriteOnce` (RWO) means that **one node** at a time may use the disk. Most cloud disks are like that. `ReadWriteMany` needs shared storage such as NFS.

A **StatefulSet** runs pods that are **not** interchangeable:

| | Deployment | StatefulSet |
|---|---|---|
| Names | random | `db-0`, `db-1`, … and they stay |
| Disk | all pods share the claims you name | **one claim per pod**, from `volumeClaimTemplates` |
| Order | all at once | starts 0, 1, 2; updates from the last to the first |

It needs a **headless Service** (`clusterIP: None`) named in `serviceName`: that gives each pod a name of its own in DNS, such as `db-0.db`.

```yaml
volumeClaimTemplates:
  - metadata: { name: files }
    spec:
      accessModes: [ReadWriteOnce]
      resources: { requests: { storage: 10Gi } }
```

### interview
I use a StatefulSet when each replica has its own identity and its own data, such as a database or Kafka. Every pod keeps its name and its own volume claim from the volumeClaimTemplates, and starts in order. A headless Service gives each pod a stable DNS name. It doesn't give replication or backups: those are the database's own job, or an operator's, and for most teams a managed database is the better choice.

### task
Postgres runs as a Deployment **without a volume**: every restart deletes the orders. Make it a **StatefulSet** named `db`:

1. one replica, with the label `app: db` and the same image, port and variables;
2. a claim template named `data`, **5Gi**, `ReadWriteOnce`, mounted at `/var/lib/postgresql/data`;
3. a headless Service `db` for port **5432**, which the StatefulSet names as its service.

### hints
1. The pod template can stay as it is, apart from the mount. The kind changes, and two fields join the spec of the StatefulSet.
2. The mount refers to the claim template by its name. You don't write a list of volumes for it.
3. A headless Service is a normal one whose cluster address is set to none.

## step what-stays
title: What happens to the disks?
kind: predict
minutes: 3
answer: 3

### concept
Kubernetes is careful with data. Scaling a StatefulSet down, or deleting it, keeps the claims and their disks (unless `persistentVolumeClaimRetentionPolicy` says otherwise). When `db-2` comes back, it gets **its own** old disk.

Deleting the **claim** is what usually deletes the data: with the reclaim policy `Delete`, the default of most cloud classes, the disk goes with it. With `Retain` it stays until someone removes it.

### interview
Volume claims created by a StatefulSet survive a scale-down and even the deletion of the StatefulSet, so data isn't lost by accident; the pod with the same number gets its old volume back. Deleting the claim itself deletes the disk when the reclaim policy is Delete. The downside is that unused disks stay, and cost money, until someone cleans them up.

### task
A StatefulSet `kafka` runs 3 replicas, each with its own claim. Someone scales it to 1 to save money, and back to 3 a week later. What do `kafka-1` and `kafka-2` find?

### choices
1. New, empty disks: the old ones were deleted with the pods
2. A copy of the disk of `kafka-0`
3. Nothing: they stay Pending, because the names are taken
4. Their own old disks, with the data of a week ago

### why
The claims `data-kafka-1` and `data-kafka-2` were never deleted, so the new pods with the same names are bound to them again. Note the "of a week ago": the application has to catch up by itself, which Kafka does and a hand-made setup may not. And for that week you paid for all three disks.

## step rwo-deployment
title: Two pods, one disk
kind: predict
minutes: 3
answer: 1

### concept
A Deployment may use a claim, but **all** its pods share that one claim. With a `ReadWriteOnce` disk, that causes a well-known problem in a rolling update: the new pod starts on another node while the old one still holds the disk. It waits in `ContainerCreating` with a `Multi-Attach error`.

Ways out: the strategy `Recreate` for a single replica (with a short downtime), a StatefulSet, or keeping files out of the pod, in object storage such as S3.

### interview
A ReadWriteOnce volume can only be attached to one node, so a Deployment that uses one can't roll normally: the new pod hangs with a Multi-Attach error while the old one waits for it to be ready. For one replica I'd use Recreate or a StatefulSet. For uploads that several replicas need, I'd use object storage rather than a shared disk.

### task
A Deployment with 1 replica stores uploads on a `ReadWriteOnce` claim. Its strategy is `maxSurge: 1`, `maxUnavailable: 0`. You release a new version, and the scheduler puts the new pod on another node. What happens?

### choices
1. Both pods use the disk until the old one stops
2. The new pod waits for the disk, the old pod waits for the new one, and the release hangs
3. The disk is copied to the other node
4. The old pod stops at once, so the disk is free

### why
The new pod can't become ready without the disk, and with `maxUnavailable: 0` the old pod isn't stopped before the new one is ready. Neither can move. It only works by luck when both pods land on the same node, which is why such a setup often works in tests and hangs in production.
