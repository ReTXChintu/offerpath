---
id: many-clients
title: Rooms, slow clients and more servers
order: 5
minutes: 35
interviewWeight: 3
topics: [websocket, websockets, socket.io]
---

## step rooms
title: Rooms
kind: code
lang: javascript
check: script
minutes: 10

### concept
Most real-time features don't talk to everybody. They talk to the people in one chat, on one document, or around one delivery. That group is called a **room** (Socket.IO's word) or a topic. It is nothing more than a map:

```text
room name → set of connections
```

Looping over all connections and asking each "are you in this room?" works with 50 users. With 50,000 it is the slowest line in your server.

Three mistakes show up in every code review:

- **Nobody asks for permission.** The room name comes from the client, so `order:1042` is a guess away. Check at the join, and check again that somebody who writes is really in the room.
- **Connections stay behind.** A browser that leaves doesn't send "leave" first. Take it out of every room when its connection closes.
- **Empty rooms stay behind.** With a room for each order, a server that runs for a month collects a million empty sets. It is a slow memory leak that no test finds.

### interview
A room is a map from a name to a set of connections. I check permission when somebody joins, because the name comes from the client. On close I remove the connection from all its rooms, and I delete rooms that became empty, otherwise a long-running process leaks memory.

### task
Write `createRooms({ mayJoin })`. It returns `{ connect, names }`.

`connect(ws, user)` takes care of a new connection. Messages from a client:

| Message | What happens |
|---|---|
| `{ type: 'join', room }` | `mayJoin(user, room)` decides. Yes: answer `{ type: 'joined', room }`. No: `{ type: 'error', error: 'FORBIDDEN', room }` |
| `{ type: 'leave', room }` | out of the room |
| `{ type: 'say', room, text }` | everybody **else** in the room gets `{ type: 'said', room, user, text }`. From somebody who isn't in the room: `{ type: 'error', error: 'NOT_IN_ROOM', room }` |

When somebody leaves a room, or their connection closes, the others in it get `{ type: 'left', room, user }`. `names()` returns the names of all rooms with at least one person in them.

### hints
1. Write one function that takes a connection out of one room. Both ways of leaving use it, and it is the place that removes an empty room.
2. On `close` you need the rooms of this connection. Keep them in a set beside it, and go through a copy, because leaving changes the set.
3. Somebody who was never in a room can still send "leave". Nobody should hear about that.

## step slow-client
title: The phone that can't keep up
kind: code
lang: javascript
check: script
minutes: 12

### concept
`ws.send()` never says no. If the client reads slowly, its TCP window fills up, the operating system takes nothing more, and Node keeps the rest **in your server's memory**. One phone on a bad train connection, 200 updates per second, and after an hour the process is killed for using too much memory. Everybody is disconnected because of one.

The number to look at is `ws.bufferedAmount`: bytes that were sent but have not left the process. What to do when it grows depends on the data:

- **Only the newest counts** (positions, prices, scores): don't send the old values at all. Keep the newest per key and send it when there is room again. This is called **conflation**. The client misses steps, but what it sees is true.
- **Every item counts** (chat messages): you can't drop any. Limit how much may wait, then close the connection. The client comes back and resumes from its last number (lesson 4), and the waiting messages are in the database, not in your memory.

In both cases somebody who doesn't read at all for a long time has to go.

You learn that there is room again from the callback of `send`, which is called when the data has left the process.

This is **backpressure**: the slow side must be able to slow down the fast side, or the difference piles up in between.

### interview
I watch bufferedAmount, because send never blocks and a slow client fills my server's memory. For positions or prices I keep only the latest value per key while the client is behind, and send that when its buffer has drained. For messages that must not get lost I disconnect it at a limit and let it resume from a stored sequence number. So one slow client can't hurt the others.

### task
Write `createFeed()` for a map with moving couriers. It returns `{ add, publish }`.

- `add(ws)` adds a connection. It leaves the feed when it closes.
- `publish(position)` gets `{ courier, lat, lng }` and brings it to everybody. What you send is always a **list** of positions as JSON.
- A client that keeps up gets each position at once.
- While more than **16 KB** wait in a client's buffer, send it nothing. Remember only the **newest** position of each courier.
- When the client reads again, it gets these newest positions, each courier once.
- If a client's buffer stays above the limit for **30 seconds**, end the connection.

### hints
1. Give each client a `Map` from courier to position. Publishing puts the position in; a second function sends what is in there, if it may.
2. That second function runs after each publish and when a `send` has finished. Empty the map before you send, so that nothing goes out twice.
3. For the 30 seconds, remember when the buffer was first found too full, and forget it when it isn't any more. Only a hard end works here: a close frame would wait in the same full buffer.

## step many-servers
title: Two servers, one room
kind: code
lang: javascript
check: script
minutes: 10

### concept
REST servers are easy to multiply, because no request needs to know about another. A WebSocket server has **state**: the connections in its memory. With two servers behind a load balancer, Ana is connected to A and Ben to B. Ana writes, A looks into its room, and Ben isn't there.

The usual answer is a **shared channel**, often Redis pub/sub. Each server subscribes to the rooms it has people in. Whoever gets a message publishes it, and each server hands it to its own people.

Details that matter:

- **One path for everybody.** Don't send to your own people directly **and** publish: they would get it twice. Publish only, and deliver what comes back from the channel. Then all servers also see the same order.
- **Subscribe only to what you need.** A server that listens to all rooms does the work of all servers.
- **Confirm a join only when the subscription is active.** Otherwise a message in that small gap is lost, and the client was told that it is in.

"Do I need **sticky sessions**?" is a common follow-up. A WebSocket stays on one server by nature, so no. Socket.IO needs them while it still uses long polling, because its requests belong together.

### interview
Each server knows only its own connections, so I put a shared channel like Redis pub/sub between them. A server publishes a message and delivers only what it receives from the channel, also to its own clients, so there are no duplicates and one order. It subscribes to a room when its first member joins and unsubscribes when the last one leaves.

### task
Write `createNode(bus)`, one server of several. It returns `{ connect }`. `bus` is this server's connection to the shared channel; it carries strings:

- `await bus.publish(channel, text)`, `await bus.subscribe(channel, (text) => …)`, `await bus.unsubscribe(channel)`

`connect(ws)` takes care of a connection. Messages from a client: `{ type: 'join', room }`, `{ type: 'leave', room }` and `{ type: 'say', room, text }`.

- Use one channel for each room, called `room:` and the name.
- After a join, answer `{ type: 'joined', room }`. From then on, no message of the room may be missing.
- A `say` reaches everybody in the room as `{ type: 'said', room, text }`, on all servers, the sender too, **once**.
- A server has at most **one** subscription for a room, and none for a room without people.

### hints
1. Keep an entry for each room: its people, and the promise of its subscription. A second person who joins waits for the same promise.
2. In `say` there is only one thing to do. The delivery happens in the function you gave to `subscribe`.
3. When the last person leaves, delete the room before you unsubscribe. Closing a connection counts as leaving.

## step channel-forgets
title: What the channel forgets
kind: predict
minutes: 3
answer: 2

### concept
Redis pub/sub delivers to whoever is subscribed **at this moment**. It keeps nothing. A server that is restarting, or that lost its connection to Redis for two seconds, misses what was published in that time, and nobody gets an error. The name for it is **at most once**.

For a "somebody is typing" sign that is perfect. For chat messages you need a second source that remembers: a database table with a sequence number, a Redis stream, or Kafka. The channel then only says "there is something new", and a client that finds a hole in the numbers asks for the missing part.

### interview
Redis pub/sub is at-most-once, so I never treat it as the record. Messages are stored first, with a sequence number, and the channel is only the fast path. If a server or a client misses something, it sees a gap in the numbers and loads the rest from the store.

### task
A chat stores nothing and sends every message only through Redis pub/sub. Server B loses its connection to Redis for **2 seconds** and then subscribes again. The WebSockets of its users stay open the whole time.

What do the users on server B see?

### choices
1. The messages of those 2 seconds arrive a little late
2. Their WebSockets close, and after the reconnect they get everything
3. The messages of those 2 seconds never arrive, and nothing tells them
4. They get these messages twice, once from Redis and once from server A

### why
For Redis, server B simply wasn't there. It doesn't keep messages for absent subscribers. Since the WebSockets stayed open, the clients have no reason to resume either. This is the hardest kind of error to find, because everything looks healthy. A sequence number in each message makes the hole visible.
