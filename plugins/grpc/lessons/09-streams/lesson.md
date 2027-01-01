---
id: streams
title: Streaming in three directions
order: 9
minutes: 40
interviewWeight: 3
topics: [grpc]
---

## step watch
title: The server streams
kind: code
lang: javascript
check: script
minutes: 10

### concept
gRPC has four kinds of calls. The word `stream` in the `.proto` makes the difference:

| Kind | In the .proto | For example |
|---|---|---|
| unary | `rpc Get (Req) returns (Res)` | read an order |
| server streaming | `rpc Watch (Req) returns (stream Res)` | follow an order |
| client streaming | `rpc Import (stream Req) returns (Res)` | upload 10,000 rows |
| bidirectional | `rpc Chat (stream Req) returns (stream Res)` | both talk when they like |

In a **server streaming** handler there is no callback. `call` is a writable stream:

- `call.write(message)` sends one message;
- `call.end()` ends the stream with the status `OK`;
- `call.emit('error', { code, details })` ends it with that status. It looks odd, and it is how grpc-js does it: `call.destroy()` sends the client nothing at all.

A stream always ends with exactly one status, so the client can tell "that was all" from "it broke".

The stream ends from the other side as well. The client cancels, its deadline passes, or its connection breaks. You hear about all three in one event, **`cancelled`**. A watcher that isn't removed there stays in your memory for ever, and "the service grows by 50 MB a day" begins like this. In grpc-js the event also comes after a call that ended normally, so the clean-up has to be harmless when it runs again.

### interview
With server streaming the client sends one request and the server writes as many messages as it wants, then ends with a status. The part that goes wrong is the clean-up: when the client cancels, its deadline passes or the connection breaks, grpc-js emits `cancelled`, and there I remove listeners and stop timers.

### task
Write `createHandlers({ store, updates })` with the method `WatchOrder`.

- `store.get(id)` returns the order or `undefined` (at once, no promise). No order: end with `NOT_FOUND`.
- Send the order as it is now.
- `updates.on(id, fn)` calls `fn(order)` for each change, `updates.off(id, fn)` removes the listener. Send each change.
- After the status `DELIVERED` nothing more will come: end the stream.
- However the call ends, no listener may be left.

### hints
1. An order can be delivered already when somebody starts to watch. Then the first message is also the last one.
2. `off` needs the same function that you gave to `on`, so give it a name.
3. Two ways lead to the end, yours and the client's. Put the removal of the listener where both pass.

## step export
title: The reader is slower than the database
kind: code
lang: javascript
check: script
minutes: 11

### concept
You export a million orders over a stream. The database can read 50,000 a second, the client writes 2,000 a second into a file. Where do the other 48,000 wait?

HTTP/2 has an answer: **flow control**. Each stream has a window, 64 KB at first. When the client doesn't read, the window fills up and your server may not send more. But `call.write()` doesn't fail then. It puts the message into a buffer **in your process** and returns `false`. That `false` is the whole message: "please wait for `drain`". Code that ignores it loads the million orders into memory.

```text
database  →  your loop  →  call's buffer  →  HTTP/2 window  →  client
                 ↑________________ false, then drain ________|
```

Waiting needs care too: if the client leaves while you wait for `drain`, that event never comes, and the database cursor stays open for ever.

### interview
call.write returns false when the buffer is full. I stop reading from the source and wait for drain, so a slow client slows down the database query and doesn't fill my memory. HTTP/2 flow control does this on the network, but inside the process it is my job. And I wait for drain or cancelled, whichever comes first, so that the cursor gets closed.

### task
Write `createHandlers(store)` with `ExportOrders`. `store.rows()` is an async generator: it reads order after order from a cursor, and closes the cursor when the loop over it ends or is left.

- Send every row, then end the stream.
- Don't read further while the call's buffer is full.
- The client cancels: stop and leave the loop, also if you are just waiting for `drain`.
- Reading fails in the middle: end with `INTERNAL` and the details `The export broke off.`

### hints
1. A `for await` loop that you leave with `return`, `break` or an exception closes the generator for you.
2. `once` from `node:events` turns an event into a promise, and it accepts a signal. The `cancelled` event can abort that signal.
3. An abort makes the waiting `once` throw. In the `catch`, ask first whether the client has gone.

## step import
title: The client streams
kind: code
lang: javascript
check: script
minutes: 8

### concept
In a **client streaming** call the client sends many messages and the server answers **once**, at the end. The handler gets both: `call` is a readable stream, and there is a callback for the single reply.

```text
client:  row  row  row  row  "that was 4"  (end)
server:                                           { imported: 3, rejected: [2] }
```

It is better than one huge request, because gRPC limits a message to **4 MB** by default and would have to hold all of it in memory. And it is better than 10,000 calls, because there is one status for the whole job.

The important question is **what counts as finished**. The `end` event looks like the answer, and it is a trap: in grpc-js the handler also gets `end` when the client **broke off**, and only a moment later `cancelled`. Code that saves on `end` saves half an import, and nobody knows which half.

So let the client say it. Here the last message has the **total** instead of an item. Collect, or write in one transaction, and commit only when the total came and fits what you counted. This also protects you from a client with a bug.

A wrong row is no reason to refuse the other 9,999. Report it in the reply, with its position, so that somebody can repair it.

### interview
For uploads I use client streaming: the client sends rows, half-closes, and the server replies once with a summary. I commit only when the client has said explicitly that it is complete, for example with a total at the end, because the end of the stream alone can also be a broken connection. Single bad rows go into the summary, and only a problem with the whole job becomes an error status.

### task
Write `createHandlers(store)` with `ImportItems`. Each message has either an `item` or, as the last one, the `total`: the number of items that were sent.

- A row is valid when `sku` isn't empty and `quantity` is above 0.
- At the end, if the total is right: save all valid rows with one `await store.saveAll(rows)`, then reply `{ imported, rejected }`. `rejected` is a list of the positions of bad rows, counted from 1.
- The total is missing or wrong, or there is no valid row: `INVALID_ARGUMENT`, and nothing is saved.
- `saveAll` throws: `INTERNAL` with the details `The items were not saved.`
- The client cancels or disappears before it has sent the total: save nothing.

### hints
1. Two listeners are enough: one collects, one finishes the job. Count all rows that arrive, not only the good ones.
2. With the loader options of this lab, a message has an extra property with the name of the oneof. It tells you which of the two was set, also when the total is 0.
3. The function that finishes is async, and nobody catches its errors for you.

## step follow
title: Both stream
kind: code
lang: javascript
check: script
minutes: 11

### concept
In a **bidirectional** call both sides have a stream of their own inside one call. They are independent: the server may answer each message, or wait for three, or talk without being asked. It is the closest thing to a WebSocket in gRPC, with types and a proper end.

Think about it when the client wants to **change its mind while the stream runs**: follow another order, stop following this one. With server streaming that would be one call for each order, or a new call for each change.

Two rules make these calls manageable:

- **The client's end is not a cancel.** `call.end()` on the client is a **half-close**: "I have nothing more to say". It can still listen. What the server does then is part of your protocol, so write it down. A cancel ends both directions at once.
- **A status ends everything.** If the client asks for one wrong order, an error status would also end the other nine it follows. So problems with a single item travel as a **message**, and the status is for the whole call.

### interview
I use bidirectional streaming when the client has to steer a running stream, for example to add and remove subscriptions. An error status would end the whole call, so errors about one item are messages in the stream. And I define what a half-close means, because end on the client's side only says that it won't send any more.

### task
Write `createHandlers({ store, updates })` with `FollowOrders`. `store` and `updates` are the ones from the first step. A client message has either `follow` or `unfollow` with the id of an order.

- `follow`: send `{ order }` as it is now, and then each change. To follow the same order twice changes nothing.
- An order that doesn't exist: send `{ problem: { id, text } }` with any text. The stream goes on.
- `unfollow`: no more changes of this order.
- The client half-closes: it still gets the changes of the orders it follows. When all of these are `DELIVERED`, the server ends the stream. If it follows nothing, it ends at once.
- A delivered order is no longer followed. And as always, when the call is over, no listener is left.

### hints
1. Keep a `Map` from the order's id to its listener. Following, unfollowing, "delivered" and the clean-up all work on that map.
2. Write a small function "end the stream if the client is done and nothing is followed", and call it wherever one of the two can become true.
3. The name of the oneof is a property of the message again, as in the import.
