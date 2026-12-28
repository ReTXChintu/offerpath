---
id: chat
title: "Classic: a chat app"
order: 9
minutes: 18
interviewWeight: 3
topics: [system design, chat, websockets, presence, message ordering, pub/sub]
---

## concept
"Design WhatsApp" (or Slack, or Messenger) is about **real-time connections**, **ordering**, **delivery guarantees** and **presence**.

The shape:

- Clients keep a **WebSocket** open to a chat server: one long-lived, two-way connection, so the server can push messages at once (no polling).
- Chat servers are **stateful**: each holds some users' connections. A registry in Redis says which server holds which user, and servers forward messages to each other through **pub/sub** (Redis pub/sub, NATS or Kafka).
- Every message is **stored first**, then delivered. Storage is partitioned by **conversation id** and sorted by a per-conversation **sequence number**, so "the last 50 messages of this chat" is one read. Wide-column stores (Cassandra, ScyllaDB) are a common choice at very large scale.
- A user who is offline gets a **push notification** and fetches missed messages when they reconnect ("give me everything after seq 1042").

## step in-order
title: In order, exactly once on screen
kind: code
lang: javascript
check: script
minutes: 7

### concept
Over a real network, messages can arrive **out of order** (two paths, a retry) and **twice** (the sender retried after a timeout, and both copies arrived). Delivery is **at-least-once**; the client makes it look exactly-once:

- the server gives each message a **sequence number per conversation** (1, 2, 3 …) when it stores it;
- the client shows messages **in seq order**: if 5 arrives before 4, it **buffers** 5 and waits (and after a short time asks the server for the gap);
- a message whose seq was already shown or buffered is a **duplicate** and is dropped.

Senders also attach a **client message id**, so a retried send is stored only once on the server (idempotency, like the payments key).

### interview
The server assigns a sequence number per conversation when it stores a message. Clients show messages in sequence order, buffer anything that arrives early, ask for gaps on reconnect, and drop duplicates by sequence number. Sends carry a client message id, so a retry after a timeout is stored once. That turns at-least-once delivery into exactly-once on the screen.

### task
Write `createReceiver(show)`. It returns `{ receive(msg) }`. Each `msg` is `{ conversationId, seq, text }`; in each conversation, seq starts at 1.

- Call `show(msg)` for each message **in seq order** per conversation: 1, 2, 3 …
- A message that arrives early is kept until the ones before it have been shown.
- A message with a seq that was already shown or is already waiting is ignored.
- Conversations are independent.

### hints
1. Per conversation, keep the next seq you expect to show and a Map of the early messages, keyed by seq.
2. When a message arrives: if its seq is below the next expected one, or already waiting, ignore it; otherwise store it.
3. Then, while the waiting messages contain the next expected seq, show it, remove it, and move the expected seq up by one.

## step receipts
title: Delivery and read receipts
kind: code
lang: javascript
check: script
minutes: 5

### concept
Receipts are a small **state machine** per message and per recipient: **sent** (stored on the server) → **delivered** (reached the device) → **read** (seen on screen). Two rules:

- **Never go backwards.** Receipts travel over the network too and can arrive late or out of order: a late "delivered" after "read" must not turn the ticks grey again.
- In a **group**, the message's ticks show the **lowest** state among the recipients: "read" only when **everyone** has read it.

Receipts are frequent and small, so they are batched ("read up to seq 1042" covers many messages at once).

### interview
Each message has a status per recipient that only moves forward: sent, delivered, read, so a late receipt can't move it back. In a group the sender sees the lowest status across members, so it shows read only when everyone has read it. Read receipts are sent as "read up to this sequence number" to cover many messages at once.

### task
Write `createStatus(recipients)` for one message. `recipients` is an array of user ids; everyone starts at `'sent'`. Return `{ mark(userId, status), overall() }`:

- `mark` sets that recipient's status (`'sent'`, `'delivered'` or `'read'`), but **only forward**: a lower status than the current one is ignored. Unknown users are ignored.
- `overall()` returns the **lowest** status among all recipients.

### hints
1. Give the three statuses a rank, for example by their position in an ordered list.
2. In mark, compare the rank of the new status with the current one and only store it when it is higher.
3. For overall, find the smallest rank among the recipients and turn it back into its name.

## step route-message
title: Two users on two servers
kind: predict
minutes: 3
answer: 1

### concept
Each chat server holds thousands of WebSocket connections, so a sender and a receiver are usually connected to **different** servers. **Presence** (online, last seen) works with heartbeats: the client pings every ~30 seconds, the server refreshes a Redis key with a TTL, and when the pings stop the key expires and the user shows as offline.

### interview
Chat servers hold WebSocket connections, so users of one conversation are often on different servers. I keep a registry of user to server in Redis and route through pub/sub: the sender's server publishes, and the receiver's server pushes over its socket. Presence uses heartbeats that refresh a key with a TTL, so a user goes offline when the pings stop.

### task
Asha is connected by WebSocket to chat server 1; Ravi is connected to chat server 7. Asha sends Ravi a message. How does it reach Ravi?

### choices
1. Server 1 stores it, and Ravi's app polls the database every second.
2. Server 1 stores it, then publishes it through a pub/sub channel (for example Redis pub/sub) that server 7 listens on for Ravi, and server 7 pushes it over Ravi's WebSocket.
3. The load balancer copies the WebSocket frame to every chat server.
4. Asha's app opens a second WebSocket directly to server 7.

### why
Servers talk to each other through pub/sub (or a router that looks up which server holds Ravi's connection in a registry), and the server that holds the connection pushes the message. Polling every second adds load and delay, a load balancer doesn't route frames between connections, and clients should not know about internal servers.
