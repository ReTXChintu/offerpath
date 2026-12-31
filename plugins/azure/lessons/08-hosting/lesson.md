---
id: hosting
title: "App Service, Container Apps, AKS"
order: 8
minutes: 18
interviewWeight: 2
topics: [azure app service, deployment slots, azure container apps, aks, workload identity]
---

## step slots
title: What moves in a slot swap?
kind: predict
minutes: 6
answer: 1

### concept
**App Service** runs web apps on machines that Azure looks after: you give it code or a container, and it handles TLS, scaling rules and patches. You pay for the **plan**, the machines, and several apps can share one.

From the Standard tier on, an app has **deployment slots**: live copies with an address of their own, such as `shop-staging.azurewebsites.net`. You deploy to `staging`, and then **swap**:

1. The settings that belong to production are applied to staging, and staging restarts with them.
2. Azure waits until every instance answers.
3. The routing is switched. No cold start, no dropped request.
4. The old version is now in staging. Swap again, and you have rolled back.

**What moves, and what stays?** The code moves. App settings move with it, unless you mark one as a **deployment slot setting**: then it is *sticky* and stays with the slot. Database addresses of production and of staging must be sticky. Some things always stay: the custom domain, scaling rules, Always On, and the **managed identity**. Each slot has its own, so the staging slot needs its own role assignments.

A database migration is not swapped at all. While both versions are alive, the schema must suit both.

### interview
I deploy to a staging slot, let it warm up, and swap, so users see no cold start, and a rollback is a second swap. Settings that belong to the environment, such as the database address, are marked as slot settings and stay; everything else travels with the code. Each slot has its own managed identity. Database changes must work for the old and the new version, because a swap doesn't cover the schema.

### task
Before the swap:

| Setting | production | staging | slot setting |
|---|---|---|---|
| code | v1 | v2 | |
| `DB_HOST` | db-prod | db-test | **yes** |
| `NEW_CHECKOUT` | off | on | no |

You swap `staging` with `production`. What does production run now?

### choices
1. v2 with db-test and NEW_CHECKOUT on
2. v2 with db-prod and NEW_CHECKOUT on
3. v2 with db-prod and NEW_CHECKOUT off
4. v1 with db-test and NEW_CHECKOUT on

### why
The code moves to production. `DB_HOST` is sticky and stays with the slot, so production keeps `db-prod`. `NEW_CHECKOUT` is an ordinary setting and travels with v2.

Without the tick at `DB_HOST`, the first choice would be true: production would write real orders into the test database. That is the classic slot accident. The first thing to look at before a swap is the preview, which lists the settings that will change.

## step scaling
title: How many replicas?
kind: code
lang: javascript
check: script
minutes: 7

### concept
**Container Apps** runs containers without a cluster for you to look after. There is Kubernetes under it, but you never see it. You get revisions, traffic splitting (90% old, 10% new), jobs, and scaling by events, also **to zero**. Its AWS relatives are App Runner and Fargate.

The scaling comes from **KEDA**. You give a minimum, a maximum and a rule, such as "one replica for every 20 messages in the queue". Every 30 seconds it works out:

`wanted = ceil(messages / messagesPerReplica)`

Then come the brakes:

- From **zero**, the first step is always to **1**.
- Going up, a step is at most to **4, or to twice the current number**, whichever is more. So a wave of messages gives 1, 4, 8, 16…
- Going down waits until less has been wanted for **300 seconds**. Otherwise a short pause would stop replicas that are needed again a moment later.
- The minimum and the maximum always hold.

With a minimum of 0, a quiet app costs nothing, and the first request pays with a cold start. Without a rule that notices work, an app at zero never wakes up again: a queue worker needs a *queue* rule.

### interview
Container Apps scales with KEDA rules: for a queue worker I set how many messages one replica should have, and it divides the queue length by that, within minimum and maximum. It steps up quickly, waits five minutes before it steps down, and can go to zero. I set the minimum to one where a cold start hurts, and the maximum so that my workers can't overrun the database behind them.

### task
Write `nextReplicas(rule, state)`, the decision for the next step.

- `rule` is `{ min, max, messagesPerReplica }`.
- `state` is `{ messages, current, quietSeconds }`: the length of the queue, the replicas that run now, and for how many seconds fewer than `current` have been wanted.
- Return the number of replicas after this step, by the rules above.

### hints
1. Start with the wanted number, and press it between the minimum and the maximum. Everything after that only decides how much of the way you go in this step.
2. There are three cases: more wanted than running, fewer, or the same. Zero replicas is a special form of the first case.
3. Going up from 3, compare 4 with twice 3 and take the larger one, then don't go beyond what is wanted. What if the minimum itself is higher than one step allows?

## step aks
title: A pod without an identity
kind: predict
minutes: 5
answer: 1

### concept
**AKS** is Kubernetes with a control plane that Azure runs. The Kubernetes lab teaches Kubernetes itself; here is only what Azure adds:

- **node pools** of virtual machines that you choose, pay for and upgrade (AKS Automatic takes much of that over);
- images from **Azure Container Registry**, which the cluster may pull from with an identity;
- **workload identity**, so that a pod has a managed identity without any secret.

Workload identity has four parts: the managed identity, a **federated credential** on it that trusts one service account of this cluster, the annotation with the client id on that **service account**, and a **label on the pod**. The label tells a webhook to put a token file and variables such as `AZURE_FEDERATED_TOKEN_FILE` into the pod. `DefaultAzureCredential` finds them. In AWS this is IRSA, or EKS Pod Identity.

Which one to take? **App Service** for a web app or API. **Functions** for event-driven pieces. **Container Apps** for containers that need events, jobs or scale to zero. **AKS** when you need Kubernetes itself, its operators, its network rules, its ecosystem, and have people who run it.

### interview
In AKS, a pod gets a managed identity through workload identity: a federated credential trusts one Kubernetes service account, and the pod carries a label so that the token is injected; there is no secret. I choose AKS only when a team needs Kubernetes features and can operate it. For most web APIs App Service is enough, and Container Apps covers containers, events and scale to zero.

### task
```yaml
apiVersion: v1
kind: ServiceAccount
metadata:
  name: files
  annotations:
    azure.workload.identity/client-id: 5f0c…      # correct
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: files }
spec:
  selector: { matchLabels: { app: files } }
  template:
    metadata:
      labels: { app: files }
    spec:
      serviceAccountName: files
      containers: [{ name: api, image: acrfiles.azurecr.io/api:1.4 }]
```

The federated credential and the role assignment are right. `DefaultAzureCredential` in the pod still doesn't get the identity `5f0c…`. What is missing?

### choices
1. A Kubernetes Secret with the client secret of the identity
2. The label `azure.workload.identity/use: "true"` on the pod template
3. The annotation must be on the Deployment, not on the ServiceAccount
4. The variable `AZURE_CLIENT_ID` with the client secret next to it

### why
Without the label, the webhook leaves the pod alone: no token file, no variables. So the workload identity credential counts as "not set up", the chain goes on, and at best finds the identity of the **node**, which has no rights on your data. You then see a 403, or a message that no identity was found, and both send you looking in the wrong place.

A secret is exactly what workload identity saves you from.
