---
id: ingress
title: "Ingress: the way in"
order: 5
minutes: 11
interviewWeight: 2
topics: [kubernetes, ingress, ingress controller, gateway api, tls, routing]
---

## step two-paths
title: One host, two services
kind: code
lang: yaml
check: script
minutes: 7

### concept
An **Ingress** is a set of HTTP rules: this host and this path go to that Service. The object alone does nothing. An **Ingress controller** (Traefik, HAProxy, a cloud's own) runs in the cluster, reads the rules and does the routing.

```yaml
spec:
  ingressClassName: traefik       # which controller should serve it
  tls:
    - hosts: [docs.example.com]
      secretName: docs-tls        # a Secret of type kubernetes.io/tls
  rules:
    - host: docs.example.com
      http:
        paths:
          - path: /search
            pathType: Prefix
            backend:
              service:
                name: search
                port: { number: 80 }
```

- **`pathType: Prefix`** compares whole path parts: `/search` matches `/search` and `/search/x`, not `/searching`. `Exact` matches only that path. The **longest** match wins, so the order of the rules doesn't matter.
- The backend names a **Service in the same namespace**, and the **Service's** port.
- The path is passed on as it is: the app behind `/search` sees `/search/x`.

The widely used `ingress-nginx` controller was retired by the Kubernetes project in March 2026. The newer **Gateway API** does the same job with more features, and splits it between the platform team (Gateway) and the app teams (HTTPRoute). The ideas are the same.

### interview
An Ingress holds HTTP routing rules, by host and path, and an Ingress controller implements them, so without a controller nothing happens. The controller sits behind one load balancer, terminates TLS with a certificate from a Secret, and forwards to ClusterIP Services. For new clusters I'd look at the Gateway API: it covers traffic splitting and header rules in the standard, and separates the platform's part from the app's.

### task
Write the Ingress `shop` for `shop.example.com`, served by the controller class `traefik`:

- everything under `/api` goes to the Service `api` (port **80**);
- everything else goes to the Service `web` (port **80**);
- HTTPS uses the certificate in the Secret `shop-tls`.

The two Services and the Secret are already in the cluster.

### hints
1. You need two paths under one host. The one for everything else is the shortest path there is.
2. Both should match whole folders, not just one address, so both have the same path type.
3. The certificate has its own section beside the rules. It lists the hosts and the name of the Secret.

## step answers-503
title: 404, 502 or 503?
kind: predict
minutes: 4
answer: 1

### concept
The status code tells you **how far a request got**:

| You see | Usually means |
|---|---|
| the connection times out | it never reached the controller: DNS, the load balancer, a firewall |
| **404** from the controller | no rule matches the host and path, or no controller serves this class |
| **503** | a rule matches, but its Service has **no ready pods** (or doesn't exist) |
| **502** | a pod was chosen, and it refused the connection or hung up: a wrong port, a crash, a pod that is shutting down |
| **504** | the pod accepted the request and didn't answer in time |

Controllers differ in details, so read the controller's own log too. From there on you follow the chain: Ingress, Service, endpoints, pod.

### interview
I follow the request through the chain. A 404 from the controller means no rule matched. A 503 means the rule matched, but the Service has no ready endpoints, so I look at the selector and at the readiness of the pods. A 502 means a pod was picked but refused or closed the connection: often a wrong targetPort, or pods that stop without draining. A 504 is a slow app.

### task
After a release, `https://shop.example.com/api/orders` answers **503**, and `https://shop.example.com/` still works. Where do you look first?

### choices
1. At the DNS record of shop.example.com
2. At the pods and endpoints of the Service `api`: probably none of them is ready
3. At the TLS certificate
4. At the Ingress controller: it is down

### why
The front page works through the same host, certificate and controller, so all of those are fine. 503 for `/api` says that the rule matched and there was no pod to send the request to. `kubectl get endpointslices` and `kubectl get pods` for `api` show whether the new pods fail their readiness probe or crash, or whether someone changed the labels.
