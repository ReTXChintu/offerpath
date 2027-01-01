---
id: project
title: "Project: live order tracking"
order: 15
minutes: 55
interviewWeight: 3
topics: [grpc, websocket]
project: true
---

## step backend
title: The gRPC service
kind: code
lang: javascript
check: script
minutes: 18

### concept
You build the "Where is my order?" feature from end to end:

```text
courier's app ──▶ tracking service ◀──gRPC stream── edge ◀──WebSocket── browser
                  (keeps the history)              (many)               (many more)
```

Each part has one job. The **tracking service** knows the truth: it numbers every update of an order, keeps them, and streams them to whoever asks. The **edge** holds the connections to the browsers and knows nothing for itself, so it can be restarted or multiplied at any time. The **browser client** comes back after each interruption and says what it has.

What ties all three together is one number, the **version** of the order. Whoever lost the connection says "I have 7", and gets 8 and the rest. It is the same idea as `Last-Event-ID`, once more.

Start with the service. The courier's app reports over mobile networks, so it repeats a report when it got no answer. A repeated report must not become a second update.

### interview
In my practice project, the tracking service numbers the updates of each order and keeps them. Consumers open a server stream with the last version they have, and get the missed updates and then the live ones. Reports carry an id, so a retry from the courier's app doesn't create a second update.

### task
**tracking.proto**: add the message `Update` and the method `Track`, as used below.

**service.js**: write `createTracking()`. It returns `{ handlers, watching }`.

`Report` adds an update to an order, which comes into being with its first report, and replies with its `version`. Versions count up from 1 for each order.

- An empty `order_id`, or a `lat` outside of −90 to 90: `INVALID_ARGUMENT`.
- The same `report_id` for the same order again: reply with the version it got the first time, and nothing else happens.
- The order is `DELIVERED` already: `FAILED_PRECONDITION` (but a repeated report still gets its version).

`Track` takes `order_id` and `after`, and streams messages `{ order_id, version, status, lat, lng }`.

- No such order: `NOT_FOUND`.
- First everything with a version above `after`, then each new update. After `DELIVERED` the stream ends.
- `watching()` is the number of open `Track` streams. It goes down when a caller leaves.

### hints
1. An order needs three things: the list of its updates, a map from report id to version, and the set of calls that watch it.
2. Look for a repeated report before you ask whether the order is delivered. The report that delivered it may be the one that is repeated.
3. Sending the history and sending a live update can be the same small function, which also knows when to end.

## step edge
title: The WebSocket edge
kind: code
lang: javascript
check: script
minutes: 18

### concept
The edge translates: a message from the browser opens a gRPC stream, and what comes out of the stream goes back over the WebSocket. Because HTTP/2 runs many streams over one connection, a stream for each order and browser is cheap.

The interesting part is that there are now **two connections that can break**, and they break independently:

- **The browser leaves.** All its gRPC streams must be cancelled, or the tracking service keeps on sending to an edge that throws it away.
- **The tracking service restarts.** All streams end with `UNAVAILABLE`, for every browser at once. The browsers are fine, and they shouldn't even notice. So the edge opens the stream again, from the last version it has passed on.

And since the edge is the door to the internet, it decides who may see what. The tracking service inside trusts it.

### interview
The edge keeps one gRPC stream per browser and order, and cancels it when the browser unsubscribes or disconnects. If the backend goes away, the edge reopens the stream from the last version it has forwarded, so a deploy of the backend is invisible to the browsers. Permissions are checked at the edge, when somebody subscribes.

### task
Write `createEdge({ tracking, mayTrack })`. It returns `{ connect }`. `tracking` is the gRPC client, `connect(ws, user)` takes care of a new connection.

| From the browser | What happens |
|---|---|
| `{ type: 'track', orderId, after }` | `mayTrack(user, orderId)` is false: `{ type: 'error', orderId, error: 'FORBIDDEN' }`. Otherwise open `Track`. If it is open already, nothing happens |
| `{ type: 'untrack', orderId }` | cancel the stream |

| From the stream | To the browser |
|---|---|
| an update | `{ type: 'update', orderId, version, status, lat, lng }` |
| it ends with `OK` | `{ type: 'done', orderId }` |
| it ends with `UNAVAILABLE` | nothing. Open it again after **1 second**, from the last version that was passed on, until it works |
| any other error | `{ type: 'error', orderId, error: 'NOT_FOUND' }` with the name of the code |

When the browser disconnects, all its streams are cancelled and nothing is opened again.

### hints
1. Keep an entry for each tracked order: its last version, the running call, and the timer if it waits. Both "untrack" and "disconnect" need all three.
2. A stream reports its end in the `status` event, whether it was good or bad. There still has to be an `error` listener.
3. Your own cancel comes back as a status too. If the entry is gone by then, there is nothing left to do.

## step survive
title: The train, the tunnel and the slow phone
kind: code
lang: javascript
check: script
minutes: 19

### concept
Two pieces are missing, one on each side of the last connection, and they belong together.

**The sender, in the edge.** A phone that reads slowly must not fill the edge's memory. Positions can be skipped: only the newest counts. But a **change of status** can't. "On its way" and "delivered" are what the customer is waiting for, and the page may play a sound for each. So the rule is: an update may be replaced by a newer one **as long as the status is the same**.

**The client, in the browser.** It comes back after each break, with backoff and jitter, and says which version it has. Skipped positions are no problem for it, because versions only have to go **up**, not one by one.

The checks then put everything together: your sender and your client, with the edge and the tracking service from the steps before, over real connections that are cut, slowed down and restarted. If your client ends with the right picture after all that, the design works.

### interview
Over a slow connection I conflate: positions are replaced by newer ones, but every status change is delivered. The client reconnects with backoff and jitter, resumes from its last version and ignores anything older. Because the version is the only state it needs, I can restart any part of the chain and the customer sees at most a short pause.

### task
**sender.js**, `createSender(ws)` returns `{ send }`. The edge uses it for everything it sends to a browser.

- `send(message)` sends at once while at most **16 KB** wait in `ws.bufferedAmount`.
- Above that, keep the message. A waiting `update` is replaced by a newer one of the same `orderId` **with the same `status`**. Everything else is kept, in order.
- When there is room again, send what was kept.

**client.js**, `trackOrder(url, orderId, { onUpdate, onDone, random = Math.random })` runs in the browser.

- Open a `WebSocket`, send `{ type: 'track', orderId, after }` with the last version you have (0 at first).
- `onUpdate(update)` for each `update` with a **higher version** than the last one.
- `done`: call `onDone()`, close, and never come back.
- The connection is lost: try again after `random() × limit`. The limit is 1000 ms, doubles with each failure up to 30,000 ms, and starts again after an update has come.

### hints
1. In the sender, a list is enough. Look only at the last waiting message of the same order: if it can be replaced, replace it, otherwise append.
2. The callback of `ws.send` tells you that data has left. That is the moment to look at the list again.
3. In the client, `done` and "connection lost" both end in the `close` listener. One variable tells them apart.
