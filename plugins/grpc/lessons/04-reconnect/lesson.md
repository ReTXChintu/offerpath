---
id: reconnect
title: Connections that die, and come back
order: 4
minutes: 34
interviewWeight: 3
topics: [websocket, websockets]
---

## step heartbeat
title: The connection that is dead and doesn't know it
kind: code
lang: javascript
check: script
minutes: 8

### concept
When a browser tab closes, the operating system says goodbye and your `close` event comes at once. But when a phone enters a tunnel, a laptop goes to sleep or a router restarts, **nobody says anything**. TCP sends nothing on a quiet connection, so silence looks exactly like "no news". Your server keeps the socket, counts the user as online and writes messages into a void. It can take many minutes, sometimes hours, until the system gives up.

So you ask. WebSocket has two small control frames for it: **ping**, and **pong** as the answer. A browser answers a ping by itself; your page doesn't even see it.

The usual pattern runs on the server, for all connections together:

1. Every 30 seconds, go through all clients.
2. Did this one not answer since the last round? End it.
3. Otherwise mark it as "not answered yet" and send a ping. The pong clears the mark.

End it with `terminate()`, not `close()`. `close()` is polite: it sends a close frame and waits for the answer, 30 seconds in `ws`. A dead peer will never answer.

The pings have a second use. They keep the connection from looking idle, so no load balancer cuts it.

What about the other side? A page can't send pings. If the client must notice a dead server quickly, the server sends a small message of its own now and then, and the client starts over when it hears nothing for a while.

### interview
TCP doesn't tell me when the other side has silently gone. So my server pings every connection every 30 seconds and terminates those that didn't answer the ping before. I use terminate and not close, because close waits for an answer that never comes. The pings also keep idle connections alive through load balancers.

### task
Write `heartbeat(wss, everyMs = 30_000)` for a `WebSocketServer`.

- Every `everyMs` each connection gets a ping.
- A connection that didn't answer the ping before is ended. So a dead one is gone at most **60 seconds** after it died.
- A client that is only quiet, but answers pings, stays connected.
- When the `WebSocketServer` closes, the timer stops.

`wss.clients` is the set of open connections.

### hints
1. Keep the mark for each connection in a `WeakSet` or as a property on the socket. A new connection starts as "alive".
2. The order inside the round matters: first judge the last ping, then send the next one.
3. The server object has a `close` event too.

## step backoff
title: Come back, but not all at once
kind: code
lang: javascript
check: script
minutes: 11

### concept
`EventSource` reconnects by itself, `WebSocket` doesn't. You write that part, and a careless version is dangerous. Your server restarts, and 50,000 browsers notice in the same second. If all of them come back after exactly one second, and again after exactly one second, they knock the new server over as soon as it is up. That is a **thundering herd**.

Three rules prevent it:

- **Exponential backoff**: the longest wait doubles with each failure: 1, 2, 4, 8 seconds, up to a limit of 30.
- **Jitter**: wait a **random** time between zero and that limit. It spreads the crowd, and it helps more than the doubling.
- **Start from the beginning only after a good connection.** A server that accepts connections and drops them a moment later is not healthy. If each short success resets the counter, you are back to hammering.

And two cases in which the client must **not** come back: the page closed the connection itself, and the server said "you are not allowed" (1008, or 4401 in our chat). Trying again with the same expired session can't work.

In the browser, a failed connection fires `error` and then `close`. The `error` event tells you nothing useful, on purpose. `close` always comes, so it is the one place to decide.

### interview
After a close I reconnect with exponential backoff and full jitter: a random time between zero and a limit that doubles up to 30 seconds. Without jitter all clients return in the same moment after a deploy. I reset the counter only when a connection has been stable for a while, and I don't retry when the server closed it for authentication or policy reasons.

### task
Write `connect(url, { onMessage, onStop, random = Math.random })`, which runs in a browser and uses its `WebSocket`. It returns `{ close }`.

- `onMessage(data)` gets the data of each message.
- After each lost or failed connection wait `random() × limit`. The limit is 1000 ms at first, doubles with each further failure, and is never above 30,000 ms.
- After a connection that was open for at least **10 seconds**, the limit starts at 1000 ms again.
- The server closes with **1008** or **4401**: don't reconnect, and call `onStop(code)`.
- `close()` ends it for good, also while it is waiting for the next try.

### hints
1. One function opens a connection, and its `close` listener plans the next call of the same function.
2. Note the time when the connection opens. In the `close` listener you can then see if it was a good one. A connection that never opened has no such time.
3. `close()` has two things to do: close the socket, and cancel a planned try. And the `close` event that follows must not plan a new one.

## step resume
title: Both directions, exactly once
kind: code
lang: javascript
check: script
minutes: 15

### concept
Reconnecting brings back the connection, not the messages. WebSocket gives you order and delivery **within one connection**. What was on its way when it broke is gone, in both directions, and neither side knows how much.

**From server to client** you know the answer from lesson 2: number the messages. The client says hello with the last number it has, the server sends the rest. The browser does not do it for you here, so the client keeps the number itself.

**From client to server** it is harder. You send "Two pizzas, please", and the connection breaks before an answer comes. Did it arrive? You can't know:

- it was lost on the way there: you must send it again;
- it arrived, and the **confirmation** was lost on the way back: sending it again orders four pizzas.

So do both halves. The client gives each message a random **id**, keeps it in an **outbox** and sends it again after a reconnect, until the server confirms it. The server remembers the ids it has handled, and confirms a second copy without doing the work again.

That is *at-least-once* delivery plus *idempotent* handling. People call the sum "exactly once". On the wire it isn't.

### interview
A WebSocket guarantees nothing across a reconnect. For server-to-client messages I use sequence numbers, and the client resumes from its last one. In the other direction each message gets a client-generated id and stays in an outbox until the server acknowledges it. The server removes duplicates by that id, because a lost acknowledgement looks exactly like a lost message.

### task
Finish both files. The messages are:

| From | Message |
|---|---|
| client | `{ type: 'hello', after }`: the first message of each connection; `after` is the last `seq` it has, or 0 |
| client | `{ type: 'send', id, text }` |
| server | `{ type: 'message', seq, text }`, with `seq` counting up from 1 |
| server | `{ type: 'ack', id }` |

**server.js**, `createChat(wss)`: after a hello, send everything after `after`, then the live messages. A `send` goes to everybody who said hello, the sender too. A second copy of a `send` is confirmed, and nothing else happens.

**client.js**, `createClient(url, onMessage)` returns `{ send }`: `onMessage(text)` is called once for each message, in order. `send(text)` works at any time, also without a connection. Nothing that was sent is lost or doubled, and the order stays.

### hints
1. The client may only count a message as received when its number is higher than the last one. That one comparison covers every kind of duplicate.
2. A `Map` from id to text keeps the order in which things were put in, and that is the order to send them again.
3. Confirm outside of the "is it new?" block: also an old message needs its confirmation, or the client sends it for ever.
