---
id: access
title: Namespaces and RBAC
order: 13
minutes: 12
interviewWeight: 2
topics: [kubernetes, rbac, namespaces, service account, role, rolebinding, least privilege, security]
---

## step rbac
title: Only what the pipeline needs
kind: code
lang: yaml
check: script
minutes: 7

### concept
Everybody who talks to the API server is a user, a group or a **service account** (for programs: pipelines, pods). **RBAC** says who may do what. There are only allow rules; everything else is refused.

- A **Role** is a list of rights inside **one namespace**. A **ClusterRole** is the same for the whole cluster.
- A **RoleBinding** gives a role to somebody. Without a binding, a role does nothing.

```yaml
kind: Role
rules:
  - apiGroups: [batch]          # Jobs are in batch/v1
    resources: [jobs]
    verbs: [get, list, create]
---
kind: RoleBinding
subjects:
  - { kind: ServiceAccount, name: robot, namespace: tools }
roleRef: { apiGroup: rbac.authorization.k8s.io, kind: Role, name: job-runner }
```

- `apiGroups` is the part of `apiVersion` before the slash. For Pods, Services and Secrets, whose version is just `v1`, it is the empty string `""`.
- Verbs: `get`, `list`, `watch`, `create`, `update`, `patch`, `delete`. A star means everything, now and in future versions: avoid it.
- `kubectl auth can-i patch deployments --as=system:serviceaccount:shop:ci -n shop` answers whether it works.

### interview
RBAC is additive: Roles list allowed verbs on resources, and bindings give them to users, groups or service accounts. I give each pipeline or app its own service account with a namespaced Role that has exactly the verbs it needs, and avoid cluster-admin and wildcards. Reading Secrets and creating pods are the rights to watch, because either one can lead to everything else in the namespace.

### task
The pipeline of the shop uses the service account `ci`, and has the role `cluster-admin`: a leaked token could delete everything.

Replace that with a Role `deployer` in the namespace `shop`, and a RoleBinding for `ci`. The pipeline must be able to:

- `get`, `list`, `watch` and `patch` **Deployments**;
- `get`, `list` and `watch` **Pods**, to follow a rollout.

Nothing else: no Secrets, no deleting, no other namespace.

### hints
1. Deployments and Pods are in different API groups, so you need two rules.
2. Both the role and the binding belong in the namespace. The binding that gives cluster-admin has to go.
3. The binding names the service account with its kind, its name and its namespace.

## step namespaces
title: What a namespace separates
kind: predict
minutes: 3
answer: 2

### concept
A **namespace** is a folder for objects: names only have to be unique inside one, `kubectl -n shop` works in it, and deleting it deletes everything in it. Teams use one per app or per environment.

A namespace is the border for:

- **names** and short DNS names;
- **RBAC** roles;
- **quotas** (`ResourceQuota`: how much CPU and memory all pods together may request);
- references: a pod can only use ConfigMaps, Secrets and claims of **its own** namespace.

It is **no** border for the network. Every pod can reach every Service in every namespace, until a **NetworkPolicy** says otherwise (and the cluster's network plugin must support those). Nodes are shared too, and some kinds, such as nodes, ClusterRoles and volumes, are in no namespace.

### interview
Namespaces separate names, access rights and quotas, and Secrets can only be used by pods in the same namespace. They don't isolate network traffic: by default any pod reaches any Service, so I add a default-deny NetworkPolicy and allow what is needed. For strong isolation, such as customers that don't trust each other or production against test, I'd use separate clusters.

### task
The namespaces `staging` and `production` are in one cluster, with no network policies. A pod in `staging` is taken over by an attacker. What can it reach in `production` through the network?

### choices
1. Nothing: namespaces are isolated from each other
2. Only Services of type LoadBalancer
3. Every Service in `production`, by its full DNS name
4. Every Service and Secret in `production`

### why
A name such as `db.production.svc.cluster.local` resolves from everywhere, and nothing filters the traffic. The Secrets are safe from it, as long as RBAC doesn't give the pod's service account rights there. A default-deny NetworkPolicy in `production` closes the network.
