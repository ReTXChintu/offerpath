---
id: running
title: Running gRPC in production
order: 11
minutes: 32
interviewWeight: 3
topics: [grpc]
---

## step one-busy-pod
title: Three servers, one of them busy
kind: predict
minutes: 4
answer: 1

### concept
HTTP/1.1 clients open many connections, and a load balancer that hands out **connections** spreads the work well enough. gRPC runs over HTTP/2: a client opens **one** connection, keeps it for hours and sends all its calls through it, side by side.

Now count what the load balancer sees: one connection. A layer 4 balancer (a Kubernetes Service, an AWS NLB) decides once, when the connection is made, and never again. It doesn't know what a call is.

There are two ways out:

- **Balance calls, not connections**: a layer 7 proxy that speaks HTTP/2, such as Envoy, Linkerd or an ALB with gRPC turned on. It opens connections to all servers and decides for each call.
- **Let the client do it**: it asks DNS for all addresses, connects to each, and takes them in turn. In Kubernetes that needs a **headless** Service, because a normal one has only one address. You build that in the next step.

### interview
gRPC multiplexes all calls over one long-lived HTTP/2 connection. A layer 4 load balancer picks a server once per connection, so one pod gets everything. I use either a layer 7 proxy like Envoy, which balances single calls, or client-side round robin over a headless service.

### task
One gateway calls the gRPC service `orders` in Kubernetes, through a normal Service (`orders:50051`). You have 1 pod with 90% CPU, so you scale to **3 pods**.

What happens?

### choices
1. Each pod gets about a third of the calls
2. The first pod stays at 90%, the two new ones do nothing
3. The gateway gets UNAVAILABLE until it is restarted
4. The calls move to the newest pod

### why
The gateway has its connection, and it is healthy. Nothing gives it a reason to open another. The Service only chooses a pod for **new** connections. After a restart of the gateway you would see another lucky pod at 90%. (A server can also limit the age of a connection, `grpc.max_connection_age_ms`, so that clients connect again from time to time. That helps with many clients, and hardly with one.)

## step balance
title: Spread the calls yourself
kind: code
lang: javascript
check: script
minutes: 10

### concept
A gRPC client is more than a socket. Behind it is a **channel**, which can hold connections to many servers. You choose how it uses them in the service config, with `loadBalancingConfig`:

- **`pick_first`**, the default: try the addresses in order and stay with the first that works.
- **`round_robin`**: connect to all of them and take turns. An address that doesn't answer is left out until it is back.

Where do the addresses come from? From the target. `dns:///orders.shop.svc:50051` asks DNS and takes **all** addresses in the answer. For a fixed list there is `ipv4:10.0.0.1:50051,10.0.0.2:50051`.

The second thing to set is **keepalive**. You know the problem from WebSockets: a server that vanished without a goodbye still looks connected. With round robin, a third of your calls would then run into their deadline, again and again. So the channel sends an HTTP/2 ping every few seconds and drops a connection that doesn't answer:

| Channel option | Meaning |
|---|---|
| `grpc.keepalive_time_ms` | how often to ping |
| `grpc.keepalive_timeout_ms` | how long to wait for the answer |

The pings only run while there are calls. For a channel that is often idle there is a third option, `grpc.keepalive_permit_without_calls`.

Don't ping more often than the server likes. Servers written in Go or C++ accept, by default, only one ping every five minutes, and close the connection of a more eager client ("too many pings"). So agree on the interval with whoever runs the server. Here both sides are yours.

Create the channel **once** and keep it. A new client for each request opens a new connection each time, and that is the most common performance mistake with gRPC.

### interview
A channel can connect to all servers and balance calls itself: round_robin in the service config and a DNS name that returns all addresses. I turn on keepalive pings, so that a server that disappeared silently is dropped, and I add a retry for UNAVAILABLE for idempotent calls. And I share one channel for the whole process.

### task
Write `createOrdersClient(Orders, addresses)`. `Orders` is the client class, `addresses` a list such as `['127.0.0.1:5001', '127.0.0.1:5002']`. Return **one** client that

- spreads its calls evenly over all addresses;
- drops a server that doesn't answer a ping: ping every **10 seconds**, wait **5 seconds**;
- tries `GetOrder` again on `UNAVAILABLE`, at most 3 attempts, so that a server that is being restarted isn't noticed.

Use `grpc.credentials.createInsecure()`.

### hints
1. Everything goes into the third argument of the client class: two options with a number, and the service config as a JSON **string**.
2. The load balancing entry is a list of objects. Each has the name of one policy as its key and that policy's settings, which may be empty, as the value.
3. The retry policy is the one from the last lesson.

## step health
title: Ready, and ready to go
kind: code
lang: javascript
check: script
minutes: 12

### concept
How does Kubernetes or a load balancer find out whether your gRPC server is fine? There is a **standard service** for that, `grpc.health.v1.Health`, and everybody knows it: Kubernetes has a gRPC probe, Envoy asks it, `grpc_health_probe` is a command-line tool for it.

It has two methods. `Check` answers once, `Watch` streams each change. The answer is `SERVING` or `NOT_SERVING`. The empty service name means "the whole server". For a service it has never heard of, `Check` ends with `NOT_FOUND`.

The same service makes a **deploy without errors** possible. When the process gets SIGTERM:

1. Say `NOT_SERVING`. Load balancers stop sending new calls.
2. **Wait a few seconds**, because they ask only now and then. Keep answering in the meantime.
3. `tryShutdown()`: no new calls, the running ones may finish. Its callback comes when all are done.
4. Some calls never finish: a `Watch` stream can be open for days. After a limit, `forceShutdown()` ends the rest. Their clients get an error and connect again elsewhere.

Without the last step the deploy hangs until Kubernetes kills the process after 30 seconds, in the middle of whatever it is doing.

### interview
I implement the standard grpc.health.v1 service, so that Kubernetes and proxies can ask. On SIGTERM I first report NOT_SERVING and keep serving for a few seconds until the load balancers have noticed. Then tryShutdown lets running calls finish, and after a grace period forceShutdown ends the streams that would never end.

### task
Write `createHealth()` and `shutdown`. The file `health.proto` is there and already loaded for you.

`createHealth()` returns `{ handlers, set }`:

- `set(service, status)` with `'SERVING'` or `'NOT_SERVING'`. At the start the server as a whole (the name `''`) is `SERVING`.
- `handlers.Check`: the status of `call.request.service`; for an unknown one `NOT_FOUND`.
- `handlers.Watch`: the status now (`SERVICE_UNKNOWN` for an unknown one), then each change. Nothing stays behind when the caller leaves.

`shutdown({ server, health, drainMs, graceMs })` returns a promise:

- say `NOT_SERVING` for `''` at once, and go on serving for `drainMs`;
- then take no new calls and let the running ones finish;
- what still runs `graceMs` later is ended. The promise resolves when all is over.

### hints
1. Keep a `Map` of statuses and a set of watchers for each name. `set` changes the one and tells the other.
2. `tryShutdown` calls back as soon as nothing is running any more, also when a `forceShutdown` made it so. So one promise covers both ways.
3. Don't let the timer for the hard end run on when everything was over before.

## step tls
title: Two sorts of certificate
kind: predict
minutes: 4
answer: 2

### concept
`createInsecure()` sends everything in plain text. Inside this lab that is fine, in production it isn't.

- **TLS**: the **server** shows a certificate. The client knows whom it is talking to, and nobody in between can read along. The server still doesn't know who the client is. In grpc-js: `grpc.credentials.createSsl(ca)` on the client, `grpc.ServerCredentials.createSsl(…)` on the server.
- **mTLS** (mutual): the **client** shows a certificate too. Now each service has an identity that can't be copied from a log, as a token can. It answers "which **service** is calling?", not "which **user** is behind it?". For the user you still send a token in the metadata.

The hard part of mTLS isn't the code. It is giving every service a certificate, renewing it every few days or hours, and accepting the old and the new one in the meantime. That is why many teams let a **service mesh** (Istio, Linkerd) do it: a proxy beside each service speaks mTLS, and your code stays `createInsecure()` to its own proxy on localhost.

### interview
TLS proves the server's identity and encrypts. With mTLS the client proves its identity too, so I can say which service may call which. It identifies the workload and not the user, so user tokens still go into the metadata. The difficult part is issuing and rotating certificates, and a service mesh can do that for us.

### task
Your services use mTLS, with a certificate for each service. `payments` only accepts calls from `orders`. An attacker takes over the `orders` service and calls `payments` to refund money for another customer.

What does mTLS do about it?

### choices
1. It refuses the call: the certificate belongs to the attacker now
2. It refuses the call: the customer's name isn't in the certificate
3. Nothing: for `payments` this is a valid call from `orders`
4. It encrypts the call, but `payments` can't read it

### why
mTLS says "this is `orders`", and that is true. Whether this customer may have this refund is a question of authorization, and `payments` must check it with something that `orders` can't make up, such as the user's own signed token. An identity for services limits what an attacker can reach. It doesn't replace the check on each object.
