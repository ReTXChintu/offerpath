---
id: sse
title: Server-sent events
order: 2
minutes: 23
interviewWeight: 3
topics: [server-sent events, sse, eventsource]
---

## step event-stream
title: One answer that never ends
kind: code
lang: javascript
check: script
minutes: 9

### concept
**Server-sent events** (SSE) are one HTTP response that stays open. The server writes a small block of text whenever it has news:

```text
event: status
data: On its way

: a comment, which the browser ignores

event: note
data: Ring twice.
data: The bell is broken.

```

The rules fit on a card:

- The content type is `text/event-stream`.
- A block ends with an **empty line**. Until that line comes, the browser waits.
- `event:` is the name to listen for; without it the event is called `message`.
- Text with a line break needs **one `data:` line for each line**. The browser joins them again.
- A line that starts with `:` is a comment.

Comments have a real use. Load balancers close a connection that has been silent for a while, often after 60 seconds. A comment every 15 seconds keeps it open.

In the browser it is one line: `new EventSource('/orders/7/events')`. It reconnects by itself when the connection breaks. Its limits: only GET, no headers of your own (so cookies, or a short-lived token in the address), text only, and only from server to browser.

One trap in front of Node: a proxy or a compression middleware may **collect** the answer before passing it on. Then everything works on your computer, and in production the events come in lumps or not at all.

### interview
SSE is a normal HTTP response with the type `text/event-stream` that stays open. Each event is a few text lines and an empty line. I like it for notifications and progress, because it goes through normal HTTP infrastructure and the browser reconnects by itself. I send a comment every 15 seconds so that no proxy closes a quiet connection, and I switch off buffering for that route.

### task
Write `createStream()`. It returns `{ handler, send, clients }`.

- `handler(req, res)` opens the stream: status 200, the type `text/event-stream`, and `cache-control: no-cache`. The headers go out **at once**, not with the first event.
- `send(event, text)` writes one event to every open stream. `text` may have several lines.
- Every **15 seconds** each open stream gets a comment line.
- `clients()` is the number of open streams. When a browser leaves, it is forgotten and its timer stops.

### hints
1. Node keeps the headers back until there is something to send. A response has a method that sends them right away; writing a first comment does it too.
2. Split the text at its line breaks and give each piece its own field name. Then finish the block with an empty line.
3. One interval for each stream is simple, and the response's `close` event is the place to stop it.

## step last-event-id
title: Nothing lost, nothing twice
kind: code
lang: javascript
check: script
minutes: 10

### concept
When the connection breaks, `EventSource` waits about three seconds (or what you send as `retry:`) and connects again. If your events had an `id:`, the new request carries the last one:

```text
GET /orders/7/events
Last-Event-ID: 41
```

So the browser does half of the work. Your half: send what came after 41, then go on live.

The hard part is the **seam** between "old" and "live". The old events come from a database, and reading takes time. Look at the two obvious orders:

- Read first, **then** subscribe: an event that is published in between is in neither. It is lost, and nobody gets an error.
- Subscribe first and pass everything on at once: events can come before older ones, or twice.

The way out is always the same, here and with Kafka, chats or game states: **subscribe first and collect, read the old ones, send them, then send the collected ones that are newer.**

And there is a third case. Nobody keeps events for ever. If 41 is so old that the log no longer reaches back to it, sending "the rest" would hide a hole. Tell the client that it must load everything again.

### interview
I give every event an increasing id. After a reconnect the browser sends Last-Event-ID, and I replay from there. To close the gap between the replay and the live events, I subscribe before I read the history, buffer what comes in, and drop what the history already contained. If the id is older than my log, I send a reset event and the client reloads its state.

### task
Write `handler({ store, live }, req, res)`. An event is `{ id, text }`, with ids that count up.

- `await store.after(id)` reads the events with a larger id, oldest first. It is a database, so it takes time. It returns `null` when the id is too old to answer that.
- `live.subscribe(fn)` calls `fn(event)` for each new event from now on, and returns a function that ends the subscription.

What the browser must get:

- each event as `id: …` and `data: …`;
- with a `Last-Event-ID`: everything after it, in order, **nothing missing and nothing twice**, also when events are published while the store is being read;
- without one (a first visit): only live events; the store isn't asked;
- the store says `null`: the event `reset` (`event: reset`, `data: {}`), then the live events;
- when the browser leaves, the subscription ends, also if the store hasn't answered yet.

### hints
1. Subscribe before the first `await`. While the history is on its way, put live events in an array.
2. Remember the id of the last event you sent. One rule is then enough for both sources: send only what is newer.
3. After the `await`, the browser may be gone already. Listen for that before you start to wait.

## step six-tabs
title: The seventh tab
kind: predict
minutes: 4
answer: 1

### concept
An open stream holds its connection for hours. With **HTTP/1.1** a browser opens at most **six connections to one host**, for all tabs together. Normal requests come and go, so nobody notices the limit. Streams don't go.

With **HTTP/2** all requests to a host share one connection as separate streams, usually up to 100 at once, and the problem is gone. Browsers only speak HTTP/2 over HTTPS, so a local test without a certificate shows you the old behaviour.

WebSockets have a limit of their own, far higher (255 in Chrome).

### interview
SSE over HTTP/1.1 has one trap: a browser allows six connections per host, and each open stream takes one. I serve it over HTTP/2, where streams share a connection. If that isn't possible, I let one tab hold the stream and share it with the others over a BroadcastChannel.

### task
Your dashboard uses `EventSource`. It is served over plain HTTP/1.1 by an old internal proxy. A colleague has it open in **six tabs** and opens a **seventh**.

What happens in the seventh tab?

### choices
1. The server refuses the connection with a 429
2. Nothing loads: the page's own requests wait until another tab is closed
3. It loads normally, and the oldest tab loses its stream
4. The page loads, but events come only every three seconds

### why
The six streams use all six connections to that host. The browser puts every further request to it in a queue, also the HTML of the page. No error appears anywhere, which makes this hard to find. Close one tab and the seventh springs to life.
