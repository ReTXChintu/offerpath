---
id: services
title: Labels, Services and DNS
order: 4
minutes: 17
interviewWeight: 3
topics: [kubernetes, services, labels, selectors, endpoints, clusterip, nodeport, loadbalancer, dns, namespaces]
---

## concept
Pods come and go, and every new one has a new IP address. A **Service** is the fixed point in front of them: one name, one virtual IP, and traffic spread over the pods behind it.

A Service has no list of pods. It has a **selector**, and Kubernetes keeps a list of the ready pods whose **labels** match it: its **endpoints**. Nothing else connects the two.

## step no-endpoints
title: The Service that matches nothing
kind: code
lang: yaml
check: script
minutes: 6

### concept
The classic Service bug: everything is `Running`, the Service exists, and every request fails. `kubectl get endpointslices` (or `kubectl describe service`) shows the reason in one line: **no endpoints**. Two things must fit:

```yaml
spec:
  selector:
    app: hello          # every pair must be on the pod's labels
  ports:
    - port: 80          # the port of the Service: what callers use
      targetPort: 8080  # the port the container listens on
```

- The **selector** must match labels of the **pods** (the template's labels), not the name or the labels of the Deployment. If it lists two labels, a pod needs both.
- **`targetPort`** must be the port the app listens on. It may also be a port's **name** from the container's `ports`, so the number is written only once. When it is missing, it is the same as `port`.

A wrong selector gives a Service **without endpoints**. A wrong `targetPort` gives endpoints, but every connection is **refused**. No error appears when you apply either of them.

### interview
A Service finds its pods by labels and only keeps ready ones as endpoints. When a Service doesn't answer, I check the endpoints first: if there are none, the selector doesn't match the pod labels or no pod is ready; if there are some and connections are refused, the targetPort is not the port the app listens on. The Service's name or the Deployment's name plays no role in the match.

### task
The pods of `orders` run, but no request to `http://orders` gets an answer. The app listens on port **3000**. Fix the **Service** (leave the Deployment as it is), so that `http://orders` on port 80 reaches both pods.

### hints
1. Compare the Service's selector with the labels in the Deployment's template. How many of its labels are on the pods?
2. With endpoints in place, look at where the traffic is sent. The app's port is documented in the container.

## step dns
title: Names across namespaces
kind: code
lang: yaml
check: script
minutes: 5

### concept
The cluster's DNS gives every Service a name:

```
<service>.<namespace>.svc.cluster.local
```

From a pod in the **same** namespace, `<service>` is enough. From **another** namespace you add the namespace: `<service>.<namespace>`. The full form works from everywhere.

- Use the Service's **`port`**, not the container's port. On port 80 an `http://` address needs no number.
- `localhost` in a container is that pod itself.
- Never write a pod's IP address, or a Service's: they change.

A short name from the wrong namespace fails with `ENOTFOUND`. A right name with a wrong port just hangs until the client gives up, because nothing answers there.

### interview
Every Service gets a DNS name, service dot namespace dot svc dot cluster.local. Inside the same namespace the short name is enough; across namespaces I use service dot namespace. Pods call each other through Services, so they don't care which pods are behind the name. If I see ENOTFOUND I check the namespace; if it hangs or is refused, I check the port and the endpoints.

### task
`web` runs in the namespace `shop`. It calls two services: `cart`, in the same namespace, and `orders`, in the namespace `sales`. Both answer on Service port **80**.

The variables were copied from a developer's laptop, so `web` reaches neither. Fix the two URLs.

### hints
1. What does localhost mean inside the web container?
2. One of the two services lives next door in another namespace. Its name alone is not enough.
3. The numbers in the URLs are container ports. Callers use the port of the Service.

## step service-types
title: Which type of Service?
kind: predict
minutes: 3
answer: 2

### concept
| Type | Reachable from | Used for |
|---|---|---|
| `ClusterIP` (default) | inside the cluster | almost everything |
| `NodePort` | also every node's IP, on a port from 30000 to 32767 | tests, or your own load balancer in front |
| `LoadBalancer` | also a public address from the cloud | one service that must be public, also when it isn't HTTP |
| headless (`clusterIP: None`) | inside; DNS returns the pods' own addresses | StatefulSets, clients that choose a pod themselves |

Each `LoadBalancer` usually is one cloud load balancer that you pay for. For many HTTP services, one load balancer in front of an **Ingress** controller (or the newer Gateway API) routes by host and path, and the services stay `ClusterIP`.

### interview
ClusterIP is the default and is only reachable inside the cluster. NodePort opens a high port on every node, mostly for tests or for an external load balancer. LoadBalancer asks the cloud for a public address. For several public HTTP services I put one load balancer in front of an Ingress or Gateway and keep the services as ClusterIP: that is cheaper and gives one place for TLS and routing.

### task
You run 12 HTTP services in a cloud cluster. Three of them must be public under `shop.example.com`, on different paths. Which setup would you choose?

### choices
1. Twelve LoadBalancer Services, so that each one has its own address
2. NodePort for the three public ones, and give the port numbers to the users
3. ClusterIP for all twelve, and an Ingress that routes the three paths
4. A headless Service for the three public ones

### why
An Ingress controller needs one public load balancer, routes by host and path to ClusterIP Services, and is one place for TLS certificates. Twelve load balancers cost twelve times as much and make internal services public. Node ports are awkward for users and depend on node addresses. A headless Service has no address at all outside the cluster.
