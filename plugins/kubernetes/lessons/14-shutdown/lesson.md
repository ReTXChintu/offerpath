---
id: shutdown
title: Stopping without dropping requests
order: 14
minutes: 20
interviewWeight: 3
topics: [kubernetes, graceful shutdown, sigterm, prestop, termination grace period, connection draining, node]
---

## concept
Pods are stopped all the time: on every release, scale-down and node upgrade. What happens when a pod is deleted:

1. The pod is marked `Terminating`. **At the same moment** two things start, and nobody waits for the other:
   - it is taken out of the Service's endpoints, and the news travels to every node and to the Ingress controller;
   - the kubelet runs the **preStop** hook, if there is one, and then sends **SIGTERM** to the container.
2. The app finishes its work and exits.
3. If it is still there after `terminationGracePeriodSeconds` (30 by default, counted from the start, the hook included), it gets **SIGKILL**.

## step sigterm
title: The Node side
kind: code
lang: javascript
check: script
minutes: 7

### concept
On `SIGTERM`, an HTTP server should:

1. **stop taking new connections**: `server.close(callback)`. The callback comes when the last open request is done, with an error if something went wrong;
2. **finish** what is in progress;
3. **close what it uses**, such as the database pool, *after* the last request, because requests need it;
4. **exit** with code 0.

And one safety net: if a request hangs, don't wait for ever. Exit by yourself a little before the SIGKILL would come, so you can still log it.

`process.exit()` right at the signal does the opposite: every open request is cut off.

### interview
On SIGTERM my service stops accepting connections, lets the requests in flight finish, then closes the database pool and exits with 0. A timer forces the exit shortly before the grace period ends. The order matters: closing the pool first would make the last requests fail. The process must really get the signal, so the container runs node directly, not through npm or a shell.

### task
Write `gracefulShutdown({ server, db, exit, timeoutMs })`. It returns the function that is called on `SIGTERM`:

1. close the server, and wait for its callback;
2. then close the database with `await db.end()`;
3. then call `exit(0)`;
4. if all that takes longer than `timeoutMs`, call `exit(1)`;
5. if closing the server or the database fails, call `exit(1)`;
6. a second signal while it is stopping does nothing.

`exit` is passed in, so the checks can see it. In the real app you would write `process.on('SIGTERM', gracefulShutdown({ … }))`.

### hints
1. Turn the callback of the server's close into a promise, so that you can wait for it like for the database.
2. The time limit is a timer that you start first and cancel when everything went well.
3. For the second signal you need one variable that lives outside the returned function.

## step prestop
title: The Kubernetes side
kind: code
lang: yaml
check: script
minutes: 6

### concept
Even an app that drains perfectly drops requests on a rollout. `SIGTERM` arrives at once, but for a second or more the nodes and the Ingress controller **still send new requests** to the pod. Its server is closed already: *connection refused*.

The fix is to wait a moment before the signal. A **preStop** hook runs first, while the app goes on serving:

```yaml
spec:
  terminationGracePeriodSeconds: 40
  containers:
    - name: hello
      lifecycle:
        preStop:
          sleep: { seconds: 10 }
```

(The `sleep` action is built in since Kubernetes 1.30. Before that people ran `sh -c "sleep 10"`, which needs a shell in the image.)

The grace period covers **everything**: the hook, and the longest request after it. If it is too short, SIGKILL cuts the rest.

### interview
Removing the pod from the endpoints and sending SIGTERM happen in parallel, so for a short time a closing pod still gets new requests. I add a preStop sleep of a few seconds, so the endpoint change reaches all nodes and the load balancer before the app stops accepting. The termination grace period has to cover the sleep plus the longest request. Together with a readiness probe and maxUnavailable 0 that gives a rollout without errors.

### task
The API handles `SIGTERM` correctly, and every release still loses requests. Most requests take 100 ms, but `GET /export` takes **12 seconds**. In this cluster, it can take up to **4 seconds** until nobody sends new requests to a stopping pod.

Change the Deployment so that a release under traffic loses **no** request, and no container is killed the hard way. A pod must still be gone within a minute.

### hints
1. The refused requests arrive in the first seconds after the signal. How can the pod go on serving a little longer?
2. The exports are cut off. Which number says how long a pod may take to stop, and what must fit into it?

## step pid-one
title: The signal that never arrives
kind: predict
minutes: 4
answer: 2

### concept
The first process in a container has **PID 1**, and `SIGTERM` goes only to it. Two traps:

- **A wrapper in front.** With `CMD npm start`, or the shell form `CMD node server.js`, PID 1 is npm or `sh`. A shell doesn't pass the signal on to your app.
- **No handler.** For normal processes, `SIGTERM` without a handler ends the process. For PID 1 the kernel **ignores** it instead. So `node server.js` as PID 1 without a handler doesn't react at all.

The cure: the exec form `CMD ["node", "server.js"]` and a handler in the app. A tiny init such as `tini` as PID 1 also passes signals on.

A sign of this problem: every pod takes exactly 30 seconds to stop, and its exit code is 137.

### interview
SIGTERM goes to PID 1 in the container. If that is npm or a shell, my app never sees it, and if node itself is PID 1 without a handler, the kernel ignores the signal. Then the pod waits out the grace period and is killed with exit code 137. I use the exec form of CMD, run node directly and register a SIGTERM handler, or put tini in front.

### task
An image ends with `CMD npm start`. The app has a perfect `SIGTERM` handler. You delete one of its pods, with the default settings. What happens?

### choices
1. npm passes the signal to a shell, the handler runs, and the pod stops cleanly
2. The app stops at once, without finishing its requests
3. The app doesn't notice anything, and is killed after 30 seconds
4. The pod can't be deleted

### why
With `npm start` there is a shell between npm and node, and the signal gets lost on the way. (npm's behaviour differs between versions, which is one more reason not to depend on it.) After the grace period of 30 seconds everything in the container gets SIGKILL: open requests are cut, and rollouts are slow because every old pod takes the full half minute.
