---
id: websocket
title: The WebSocket connection
order: 3
minutes: 30
interviewWeight: 3
topics: [websocket, websockets, ws, socket.io]
---

## step handshake
title: From HTTP to WebSocket, by hand
kind: code
lang: javascript
check: script
minutes: 10

### concept
"How does a WebSocket start?" is a favourite question, and the answer is short: as an HTTP request that asks to become something else.

```text
GET /live HTTP/1.1                     HTTP/1.1 101 Switching Protocols
Upgrade: websocket                     Upgrade: websocket
Connection: Upgrade                    Connection: Upgrade
Sec-WebSocket-Version: 13              Sec-WebSocket-Accept: s3pPLMBiTxaQ9k…
Sec-WebSocket-Key: dGhlIHNhbXBsZS…
```

`Sec-WebSocket-Accept` is made from the key: append the fixed text `258EAFA5-E914-47DA-95CA-C5AB0DC85B11` from the standard, take the SHA-1, write it as base64. It is **not security**. It proves that the other side speaks WebSocket and is not a cache or an old web server that answers anything.

After the empty line, the same TCP connection carries **frames**. A short text from the server looks like this:

| Byte | Content |
|---|---|
| 1st | `0x81`: the last (and only) part of a text message |
| 2nd | the length in bytes, when it is below 126 |
| rest | the text in UTF-8 |

Frames from a browser also carry a random mask, frames from a server don't. Other frame types are binary, close, ping and pong.

Node gives you the request in the `upgrade` event of the HTTP server, with the raw socket. There is no `res`: you write the answer yourself. You would use the `ws` package for that at work. Doing it once takes the magic out of it.

### interview
A WebSocket starts as an HTTP/1.1 GET with the Upgrade header. The server answers 101 with a hash of the client's key, and from then on the same TCP connection carries frames in both directions. So cookies, the Origin header and the load balancer's routing all happen in that first request, and that is my only chance to refuse it with a normal status code.

### task
Write `upgrade(req, socket)`, the listener for the server's `upgrade` event.

- A good request gets the 101 answer with the three headers, and right after it one text frame with the word `welcome`.
- A `Sec-WebSocket-Version` other than 13: status **426** (Upgrade Required) with the header `Sec-WebSocket-Version: 13`, and the connection ends.
- No `Sec-WebSocket-Key`: status **400**, and the connection ends.

HTTP wants `\r\n` at the end of each line, and an empty line after the headers.

### hints
1. Build the answer as one list of lines and join it. Don't forget that the list ends with two line ends.
2. `createHash` can give you base64 directly. Going through a hex string first gives another result.
3. The length in the frame counts bytes. A `Buffer` made from the text knows its own length.

## step messages
title: One bad message must not stop the server
kind: code
lang: javascript
check: script
minutes: 10

### concept
With REST, Express gives you a route, a body parser and an error handler, and one bad request fails alone. A WebSocket gives you **text**, and everything else is your job. All users share one process, so an exception that nobody catches in a `message` listener takes down **everyone's** connection.

So write yourself a small protocol. Three decisions carry most of it:

- **A type** says what a message is, like a route.
- **An id** chosen by the client comes back with the answer. Answers can overtake each other, and without an id nobody knows which question they belong to.
- **Errors are messages too.** There is no status code any more. A wrong message gets an error answer; the connection stays open.

Some things are not worth an answer, and you close the connection with a **code**: 1003 for a kind of data you don't accept, 1008 when somebody breaks your rules, 1009 when a message is too big. Your own codes start at 4000.

And set a **limit for the size**. In `ws` the option is `maxPayload`, and its default is 100 MB. When a message is bigger, `ws` closes the connection with 1009 and emits `error` on that socket. In Node an `error` event without a listener is an exception. Yes: one large message can then end the whole process.

### interview
A WebSocket only transports messages, so I define a protocol: a type, a request id that comes back in the answer, and errors as messages. I parse inside a try, validate, and look the type up in a fixed list. I set maxPayload, and every socket has an error listener, because otherwise one bad client can crash the process for everybody.

### task
Write `createSocketServer(server, handlers)`. It starts a `WebSocketServer` on the given HTTP server and returns it. `handlers` maps a type to a function, for example `{ 'order.get': async (data) => … }`.

A message is JSON: `{ "id": 7, "type": "order.get", "data": { … } }`.

- The handler's result goes back as `{ "id": 7, "result": … }`.
- No JSON, or JSON that is not an object: `{ "error": "BAD_MESSAGE" }`.
- A type that is not in `handlers`: `{ "id": 7, "error": "UNKNOWN_TYPE" }`.
- The handler throws: `{ "id": 7, "error": "FAILED" }`. The reason goes to `console.error`, not to the client.
- After all of these the connection stays open.
- A **binary** message: close with the code 1003.
- A message above **16 KB** (16 × 1024 bytes): the connection closes with 1009, and the server lives on.

### hints
1. The `message` listener gets two arguments. The second one tells you if it was binary; the first is a `Buffer` in both cases.
2. Not all valid JSON is an object: a number, a list and null are valid too. And every JavaScript object has a function called `toString`, although nobody put it there.
3. Put the async part into a function of its own with one try around everything that can fail.

## step auth
title: Who is connecting?
kind: code
lang: javascript
check: script
minutes: 10

### concept
The browser's `WebSocket` has no option for headers, so an `Authorization` header is impossible. What is left:

- **The session cookie.** The browser sends it with the handshake. It also sends it when **another website** opens a connection to you, because the same-origin policy and CORS don't apply to WebSockets. That attack is called **cross-site WebSocket hijacking**, and the defence is to check the `Origin` header against a list.
- **A ticket.** The page calls a normal, authenticated endpoint and gets a random value. It opens `wss://…/live?ticket=…`. Addresses end up in logs, so the ticket works **once** and for **half a minute**. A JWT in the address would stay valid in every log it passes.
- **A first message** with the token. That works too, but strangers hold open connections until they send it, so you need a deadline.

Check all of this **before** you accept the upgrade. Then a refusal is a normal 401 or 403.

And one thing is easy to forget: a REST call is checked each time, a connection only **once**. It may live for a day. When the user signs out or is blocked, somebody has to close it.

### interview
Browsers can't set headers on a WebSocket, so I use a short-lived, single-use ticket from a normal authenticated endpoint, or the session cookie. I check the Origin header in both cases, because CORS doesn't protect WebSockets. I refuse during the upgrade with a real 401 or 403. And since the connection outlives the check, I close it when the session ends.

### task
Write `createGate({ origins, onConnect })`. It returns `{ issue, upgrade, signOut }`.

- `issue(userId)` returns a random ticket (at least 16 characters). It is called by an endpoint that knows the user.
- `upgrade(req, socket, head)` is the listener for the HTTP server's `upgrade` event:
  - the `Origin` is not in the list `origins`: 403;
  - the `ticket` in the address is missing, unknown, **used before** or **older than 30 seconds**: 401;
  - otherwise accept it with the given `wss` and call `onConnect(ws, userId)`.
- `signOut(userId)` closes all connections of that user with the code **4401**.

`refuse(socket, status, text)` and the `wss` are there already.

### hints
1. Delete a ticket as soon as somebody shows it, and only then ask if it was still good. Then it can't be used twice, whatever happens next.
2. `wss.handleUpgrade` takes the three arguments of the listener and a callback that gives you the open connection.
3. One user can have a phone and a laptop: keep a set of connections for each user, and take a connection out when it closes.
