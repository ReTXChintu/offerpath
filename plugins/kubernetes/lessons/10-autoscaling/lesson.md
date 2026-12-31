---
id: autoscaling
title: The HorizontalPodAutoscaler
order: 10
minutes: 14
interviewWeight: 3
topics: [kubernetes, hpa, autoscaling, metrics server, scaling, stabilization]
---

## step hpa
title: Scale with the load
kind: code
lang: yaml
check: script
minutes: 7

### concept
A **HorizontalPodAutoscaler** (HPA) changes the number of replicas so that a metric stays near a target. Every 15 seconds it compares the average over the ready pods with the target:

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata: { name: hello }
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: hello }
  minReplicas: 2
  maxReplicas: 8
  metrics:
    - type: Resource
      resource:
        name: cpu
        target: { type: Utilization, averageUtilization: 60 }
```

- `averageUtilization: 60` is **60% of the CPU request**, not of the node and not of the limit. A container **without a CPU request** can't be scaled this way: the target shows `<unknown>`.
- It needs the **metrics server** in the cluster.
- It scales up at once and down slowly: it waits five minutes and uses the highest value it saw in that time, so it doesn't flap.
- `maxReplicas` protects what is behind the app. Ten times the pods are ten times the database connections.

### interview
The HPA adjusts the replica count to keep a metric at a target, for CPU as a percentage of the request, so every container needs a CPU request. It scales up quickly and waits five minutes before scaling down. I pick the target with room for the time new pods need to start, and a maximum the database can handle. For queue workers CPU is a poor signal; I'd scale on the queue length instead, for example with KEDA.

### task
The API has quiet nights and busy days. Write the HPA `api` for the Deployment `api`:

- between **2** and **10** replicas;
- a target of **70%** CPU utilization.

At its busiest, the API needs about **1.4 cores** in all. The HPA must be able to read a utilization, so give the container the CPU request it is missing: **250m**.

### hints
1. There are two changes: one in the container of the Deployment, and one new object.
2. The HPA points to its target by API version, kind and name.
3. If the target shows unknown, the HPA has nothing to calculate a percentage of.

## step do-the-maths
title: Do the maths
kind: predict
minutes: 3
answer: 2

### concept
The formula is short, and interviewers like it:

```
desired = ceil( current replicas × current value / target value )
```

If the ratio is within 10% of 1, nothing happens. With several metrics, the HPA calculates each one and takes the **highest** answer.

### interview
Desired replicas are the current replicas times the current value divided by the target, rounded up. For example, 4 pods at 90% with a target of 60% become 6. There is a tolerance of 10%, and with several metrics the largest result wins.

### task
A Deployment has 4 pods, each with a CPU request of 200m. The HPA's target is 60%, with 2 to 10 replicas. Each pod uses **180m** right now. How many replicas does the HPA want?

### choices
1. 4: every pod is still below its request
2. 5
3. 6
4. 10

### why
180m of a 200m request is 90%. 4 × 90 / 60 = 6. With 6 pods, the same load is 120m per pod, which is 60%: right on the target.

## step who-owns-replicas
title: Two bosses for one number
kind: predict
minutes: 4
answer: 1

### concept
The HPA writes `spec.replicas` of the Deployment. If your manifest **also** has `replicas`, every `kubectl apply` or GitOps sync writes its own number back, and the HPA corrects it a little later.

So when an HPA manages a Deployment, leave `replicas` **out** of the manifest. One warning: the first apply after you remove the line sets it to the default, 1, once. Do that at a quiet time, or remove the field from the "last applied" annotation first.

### interview
With an HPA I leave replicas out of the Deployment manifest. Otherwise each deploy resets the count to the number in git, and at peak time that means a sudden drop in capacity until the HPA scales up again. Argo CD can also be told to ignore differences in that field.

### task
A Deployment's manifest says `replicas: 2`, and an HPA has scaled it to 9 for the lunchtime peak. The pipeline applies the same manifest with a new image. What happens?

### choices
1. The new version rolls out with 9 replicas: the HPA has priority
2. The Deployment goes down to 2 replicas in the middle of the peak, and the HPA scales it up again over the next minutes
3. The API server refuses the change, because an HPA owns the field
4. The HPA is switched off until someone applies it again

### why
There is no priority between them: `replicas` is a plain field, and the last writer wins. Seven pods are stopped at once, the two that are left are overloaded, and the HPA needs a few rounds of 15 seconds, plus the start time of the pods, to get back to 9.
