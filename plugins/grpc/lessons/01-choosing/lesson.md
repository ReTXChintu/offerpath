---
id: choosing
title: When the server has news
order: 1
minutes: 18
interviewWeight: 3
topics: [websocket, server-sent events, real-time apis]
---

## step this-lab
title: How this lab works
kind: read
minutes: 4

### concept
A REST API answers when it is asked. This lab is about the other half: the server has news **now** (the order is at the door, somebody wrote in the chat), or two services talk so often that one HTTP request per question is too slow or too loose. You will use five tools, and above all learn when each one is the right one:

| | Who may speak | What it runs on | Typical use |
|---|---|---|---|
| **Polling** | the client asks again and again | normal HTTP | news that may be a minute late |
| **Server-sent events** (SSE) | the server, in one long answer | normal HTTP | notifications, progress, prices |
| **WebSocket** | both, at any time | one TCP connection, started as HTTP/1.1 | chat, games, editing together |
| **gRPC** | both, with typed messages | HTTP/2 | service to service |
| **Webhook** | another company's server calls yours | normal HTTP | "the payment went through" |

What is real here, and what isn't:

- **The protocols are real.** Your servers listen on your own computer, with Node's `http`, the `ws` package and the official `@grpc/grpc-js`. Real bytes travel; the output under the checks shows what was sent.
- **The network is broken on purpose.** The checks put a small relay between client and server. It can cut a connection, let it go silent without telling anybody, or act like a phone that reads too slowly.
- **Time is virtual.** `setTimeout`, `setInterval` and `Date.now()` run on a clock the checks move. A heartbeat every 30 seconds or a retry after a minute costs you no waiting.
- **Nothing leaves your computer.** Browsers are played by small clients. The shared channel between two servers (lesson 5) is a model of Redis pub/sub, not Redis. TLS certificates, load balancers and WebRTC are only explained.

### Several files in one editor
Some steps have a `.proto` file and a server side by side. A line like `// ==== file: orders.proto ====` starts a file. Line numbers in messages are the lines of the editor.

### interview
If this lab is your only practice with gRPC, say so: "I have built gRPC services in a learning project, with streaming, deadlines and retries over real connections, and I have used WebSockets. I haven't run gRPC in production yet." Then explain what happens when a connection breaks. That is the part interviewers listen to, and the part you practise here.

## step polling-cost
title: What polling costs
kind: predict
minutes: 4
answer: 2

### concept
**Polling** is the simplest way to get news: ask every few seconds. Don't laugh at it. It works through every proxy, it needs no open connections, a restarted server loses nothing, and every developer understands it. For a report that is ready "in a few minutes" it is the right answer.

Its price is easy to work out:

- **Requests per second** = clients ÷ interval, whether or not anything happened.
- **How late** the news is: half the interval on average, the whole interval at worst.

So you can have few requests or fresh news, not both. **ETags** make each empty answer smaller (a 304 without a body), but they don't make fewer requests.

### interview
I start from two numbers: how late may the news be, and how often does it change? If a minute is fine, I poll, because it is stateless and hard to break. If it must be there within a second and changes rarely, polling is nearly all waste, and I hold a connection open instead.

### task
6,000 customers have the "Where is my order?" page open. It polls every **5 seconds**. An order changes its state about every **10 minutes**.

How many requests per second arrive, and how many of them bring something new?

### choices
1. 20 per second, and about half of them bring news
2. 1,200 per second, and about 1 in 10 brings news
3. 1,200 per second, and about 1 in 120 brings news
4. 30,000 per second, and about 1 in 120 brings news

### why
6,000 clients ÷ 5 seconds = 1,200 requests per second. Each customer asks 120 times in 10 minutes (600 ÷ 5), and one of those times the order has changed. More than 99% of the work says "nothing new", and the news is still up to 5 seconds late.

## step long-poll
title: Long polling
kind: code
lang: javascript
check: script
minutes: 10

### concept
**Long polling** is polling with patience. The client asks "anything after number 7?". If there is, the server answers at once. If not, it **keeps the request open** and answers the moment something happens. After a while without news it gives an empty answer, and the client asks again.

It gives you fresh news over plain HTTP, and it was how chats worked before WebSockets. It is still the fallback when a company's proxy blocks everything else (Socket.IO starts with it). Three details decide whether it is correct:

- **The client says what it has** (`after=7`). Between two requests nobody is listening. Without that number, news that comes in this gap is lost.
- **The server answers before the proxies lose patience.** Many load balancers cut a silent request after 60 seconds, so 25 to 30 seconds is a usual limit.
- **People leave.** A closed tab must not leave a timer and a `res` object behind.

In Node a waiting request costs a socket and a little memory, not a thread. That is why this is cheap here, and was expensive in servers with one thread per request.

### interview
With long polling the server holds the request until there is news or a timeout of about 25 seconds. The client sends the id of the last thing it has, so nothing is lost between two requests. I use it as a fallback. For new work I prefer server-sent events, because they do the same with one request and the browser reconnects by itself.

### task
Write `createNews()`. It returns `{ publish, handler, waiting }`.

- `publish(text)` stores an item `{ id, text }`. Ids count up from 1.
- `handler(req, res)` serves `GET /news?after=N`:
  - there are items with an id above `N`: 200 and the JSON `{ "items": [...] }` with all of them, at once;
  - there are none: wait. The next `publish` answers the request with the new item;
  - nothing for **25 seconds**: status 204 without a body.
- `waiting()` is the number of requests that wait now. A browser that went away doesn't count any more.

### hints
1. Keep one entry for each waiting request in a `Set`. Answering, giving up and "the browser left" all begin in the same way: take the entry out and clear its timer.
2. The response tells you when the other side is gone: its `close` event comes after a normal end too, so what you do there must do no harm the second time.
3. A publish answers everybody who waits. Each of them asked for "after N" and has seen everything before, so the new item is their whole answer.
