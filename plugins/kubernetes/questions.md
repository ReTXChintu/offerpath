# Kubernetes interview questions

Short model answers. Say them in your own words, and only claim what you have done yourself: this lab runs on a simulator, so "I practised this on a simulated cluster" is honest, "I ran this in production" is not.

## How it works

### 1. What does Kubernetes do, in two sentences?
You describe the state you want, such as three copies of this image behind this name, and Kubernetes keeps reality equal to it on a group of machines. Controllers compare the desired state with the actual one all the time and act on the difference, so crashed containers and lost nodes are repaired without anyone doing anything.

### 2. What happens after you run kubectl apply on a Deployment?
kubectl sends the object to the API server, which checks it and stores it in etcd. The Deployment controller creates a ReplicaSet, the ReplicaSet controller creates the pods, the scheduler chooses a node for each, and the kubelet on that node pulls the image and starts the containers. Each part watches the API server and does its own small job; nobody runs the whole sequence.

### 3. Pod, ReplicaSet, Deployment: what is each one for?
A pod is one or a few containers that share a network address and run on one node. A ReplicaSet keeps a number of identical pods alive. A Deployment owns one ReplicaSet per version of the template and moves pods from the old one to the new one, which gives rolling updates and rollbacks. I write Deployments and leave the other two to Kubernetes.

### 4. When do you use a StatefulSet, a DaemonSet or a Job instead of a Deployment?
A StatefulSet when each replica has its own identity and disk, such as a database. A DaemonSet when every node needs one pod, such as a log collector. A Job for work that ends, such as a migration, and a CronJob for the same on a schedule. Everything stateless that runs for ever is a Deployment.

### 5. How do labels and selectors connect things?
Labels are key and value pairs on objects, and a selector is a condition on them. A Deployment finds its pods that way, a Service finds its endpoints, and so do disruption budgets and network policies. Nothing checks that a selector matches something, so a typing mistake doesn't give an error: it gives a Service without endpoints.

## Releases and health

### 6. Explain maxSurge and maxUnavailable.
They set the pace of a rolling update: maxSurge is how many pods may exist above the wanted number, maxUnavailable how many may be missing below it. With surge 1 and unavailable 0, capacity never drops, but the cluster needs room for one more pod. Percentages are rounded up for the surge and down for the unavailable ones.

### 7. Liveness, readiness and startup probes: what does each failure do?
A failing readiness probe takes the pod out of its Services, and nothing restarts. A failing liveness probe restarts the container. The startup probe holds the other two back until the app is up, and restarts the container if that takes too long. So dependencies belong in readiness, and liveness checks only the process itself.

### 8. How do you release without losing a request?
A readiness probe that tells the truth, maxUnavailable 0, and a clean stop. The clean stop has two halves: the app finishes its open requests on SIGTERM, and a preStop pause of a few seconds keeps it serving while the network learns that the pod is leaving. The grace period must cover the pause plus the slowest request.

### 9. Scenario: every release causes a short burst of 502 errors. Where do you look?
At both ends of a pod's life. If the errors come when new pods start, the readiness probe is missing or passes before the app listens. If they come when old pods stop, the app exits at once on SIGTERM, or it closes its server while the Ingress still sends requests. I'd compare the times of the errors with the pod events, and then add a real readiness probe, a preStop pause and a graceful shutdown.

### 10. Scenario: the database was away for two minutes, and your API needed fifteen more to recover. Why?
The liveness probe probably checks the database. Every pod was restarted several times, and after repeated restarts Kubernetes waits up to five minutes before the next one. Then all pods started cold at the same time. I'd move the database check into the readiness probe and keep liveness about the process only.

### 11. Scenario: a rollout has been stuck for an hour. What is the state of your service, and what do you do?
The old pods still serve, because the Deployment only removes them when new ones are ready. If users are not affected I have time: kubectl get pods shows the status of the new pod, describe shows the events, and the previous logs show a crash. If it can't be fixed quickly I run kubectl rollout undo, or revert the commit with GitOps. In the pipeline, kubectl rollout status should have failed after the progress deadline.

## Networking and configuration

### 12. ClusterIP, NodePort, LoadBalancer, Ingress: how do they fit together?
ClusterIP is an internal address in front of a set of pods, and the default. NodePort also opens a high port on every node, and LoadBalancer also asks the cloud for a public address. An Ingress is not a Service: it holds HTTP rules for hosts and paths, and a controller behind one load balancer routes them to ClusterIP Services. The Gateway API is the newer standard for the same job.

### 13. Scenario: the pods are Running, but the Service doesn't answer. What do you check?
First the endpoints of the Service. None: the selector doesn't match the pods' labels, or no pod is ready. Some, but connections are refused: the target port isn't the port the app listens on, or the app listens only on localhost inside the container. If the Service works from inside the cluster, the problem is further out, in the Ingress, its class or DNS.

### 14. How does one service find another one?
By DNS. The name of the Service is enough inside the same namespace; from another namespace it is the service name, a dot and the namespace. The name leads to a stable virtual address, and the traffic goes to one of the ready pods. Pod addresses change all the time, so nothing should use them.

### 15. Is a Kubernetes Secret safe?
Not by itself. The values are base64, not encrypted, so the YAML doesn't belong in git, and etcd needs encryption at rest. A Secret is still better than a ConfigMap, because access can be limited with RBAC. Whoever can create pods in a namespace can read all its Secrets. For more, I'd use an external secret manager, or encrypted manifests such as Sealed Secrets or SOPS.

### 16. Scenario: you changed a ConfigMap and nothing happened. Why?
Environment variables are read once, when the container starts, so running pods keep the old values until they are replaced. Mounted files are updated after about a minute, but the app must read them again. I'd restart the rollout now, and for the future put a hash of the content into the name or into an annotation of the pod template, so that a change causes a rollout by itself.

## Resources and scheduling

### 17. Requests and limits: what is the difference, and what happens at the limit?
Requests are for the scheduler: a node is only chosen when its free requests are enough. Limits are enforced while the container runs: over the memory limit it is killed, at the CPU limit it is slowed down. I set requests for both, close to the real use, and a memory limit. I'm careful with CPU limits, because throttling shows up as slow answers without any error.

### 18. Scenario: a pod restarts every few hours with exit code 137. What do you do?
137 means it was killed with SIGKILL, and describe tells me whether the reason is OOMKilled. If it is, I look at the memory graph. A line that keeps climbing is a leak, and a higher limit only delays it; I'd take heap snapshots. A flat line close to the limit means that the limit is too low. If it isn't OOMKilled, I check for a failing liveness probe, or an app that ignores SIGTERM.

### 19. Scenario: new pods stay Pending, although the nodes are at 20% CPU. How can that be?
The scheduler counts requests, not use. If the pods on the nodes requested nearly everything, there is no room, however idle the machines are. The event on the pod says which reason applies to how many nodes. I'd compare the requests with the real use and lower those that are far too high. Other reasons are taints, a node selector that matches nothing, and a volume in another zone.

### 20. How does the HorizontalPodAutoscaler decide, and what does it need?
Every 15 seconds it calculates the current replicas times the current value divided by the target, and rounds up. CPU utilization is a percentage of the request, so the containers need CPU requests, and the cluster needs the metrics server. It scales up at once and waits five minutes before it scales down. I leave replicas out of the manifest, or every deploy resets the number.

### 21. Taints, tolerations and affinity: how do you dedicate nodes to one team?
A taint on the nodes keeps all other pods away. The team's pods get a toleration, which only permits those nodes, and a node affinity or selector, which makes them go there. With only one of the two, either the team's pods run elsewhere or they are not allowed on the nodes at all.

### 22. How do you keep a service up while nodes are upgraded?
Several replicas, spread over nodes and zones with topology spread constraints, and a PodDisruptionBudget. During a drain, the budget refuses an eviction that would leave too few ready pods. It must allow at least one pod to leave, or the upgrade hangs. It covers planned work only, not a machine that dies.

## Access, tools and judgement

### 23. How does RBAC work, and what would you give a pipeline?
Roles list verbs on resources, and bindings give a role to a user, a group or a service account. There are only allow rules. For a pipeline I'd create its own service account and a Role in one namespace that can read and patch Deployments and read pods. No wildcards, no cluster-admin, no access to Secrets unless it really needs one.

### 24. Helm or Kustomize?
Kustomize patches plain YAML and is built into kubectl: good for our own services in a few environments. Helm fills in templates and gives versioned packages: good for software that others install with many options, and most third-party tools come as charts. Many teams use both, applied from git by Argo CD or Flux.

### 25. Scenario: a team of three wants Kubernetes for one API and one database. What do you say?
I'd ask what problem it should solve. Kubernetes brings upgrades, networking, monitoring and a lot to learn. For one API, a managed container service or a virtual machine with Docker Compose does the job, with a managed database beside it. I'd move when there are many services, a need to scale parts separately, or a platform team that runs a cluster anyway, and even then I'd take a managed one.
