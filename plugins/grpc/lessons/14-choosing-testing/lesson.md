---
id: testing-choosing
title: Testing, and choosing the right tool
order: 14
minutes: 25
interviewWeight: 3
topics: [grpc, websocket, webrtc]
---

## step write-the-test
title: The test that finds the bug
kind: code
lang: javascript
check: script
minutes: 13

### concept
How do you test a streaming method? Not by calling the handler with a made-up `call` object. Such a test passes while the real thing hangs, because the fake never cancels, never has a deadline and never breaks. Start the **real server on port 0** in the test process and use the **real client**. It takes a few milliseconds.

What to look at, beyond the happy path:

- **the end**: does the stream end, and with which status?
- **the wrong request**: the right code, and no message before it;
- **what stays behind** after a cancel. Memory leaks don't show in the output, so count listeners, timers or open streams.

Two habits keep such tests healthy. **Give each call a deadline**, so that a stream that never ends is a red test after two seconds and not a CI job that hangs for an hour. And **wait for an event, not for a time**: `await` the status of the call, where you can.

For looking at a running service by hand there are `grpcurl` (curl for gRPC) and Postman. Both need the schema: either the `.proto` file, or **server reflection**, a standard service through which a server describes itself. Turn reflection on inside, and think twice before you offer it to the internet. grpc-js itself tells you what it does with the environment variables `GRPC_TRACE=all` and `GRPC_VERBOSITY=DEBUG`. For WebSockets, the browser's network tab shows each frame.

### interview
I test gRPC services against a real server on a free port with the real client, because deadlines, cancellation and status codes only exist there. Each call in a test has a deadline. I test the end of streams and the error codes, and I check that nothing is left behind after a cancel. For manual checks I use grpcurl with reflection.

### task
The method `WatchOrder` from lesson 9 is running. It sends the order as it is, then each change, ends after `DELIVERED`, says `NOT_FOUND` for an unknown order, and removes its listener when the call is over.

Write the tests. Each one is a function in `tests` and throws when something is wrong (use `assert`). It gets

- `client`: the real gRPC client, for `client.WatchOrder({ id }, { deadline })`;
- `orders.set(id, status)`: creates or changes an order, and tells all watchers;
- `orders.listeners()`: how many watchers are registered now.

`collect(call)` is there: it resolves with `{ messages, code }` when the call has ended.

Your tests must pass with the right server. And each of **five broken servers** must make at least one of them fail.

### hints
1. Go through the description of the method: each half-sentence is a promise, and each promise is worth an assertion.
2. To see the changes, start to collect first, then wait a moment until the first message is there, and then change the order.
3. After a cancel, the server needs a moment to hear about it. And compare the whole list of messages, not only its length.

## step webrtc
title: And WebRTC?
kind: predict
minutes: 4
answer: 2

### concept
**WebRTC** connects two browsers **directly**, for video, audio and data. It runs over UDP, so a lost packet is skipped and not waited for. That is right for a voice, and wrong for a chat message.

Directly doesn't mean without servers. You need three things around it:

- **Signalling.** Before they can talk, the two sides must exchange a description of what they can do (SDP) and the addresses at which they may be reached (ICE candidates). WebRTC doesn't say how. Usually it is **your WebSocket**.
- **STUN.** A computer behind a router doesn't know its public address. A STUN server tells it.
- **TURN.** In some networks a direct connection is impossible. Then a TURN server passes all the data on. It costs bandwidth, and something like one call in ten needs it.

With more than a few people, everybody sending to everybody is too much. Then each sends once to a media server (an **SFU**), which passes the streams on.

### interview
WebRTC is for audio and video between browsers, with low latency over UDP. I still need a signalling channel, which is often a WebSocket, a STUN server so that peers find their public addresses, and a TURN server as a relay for networks that block direct connections. For group calls I would use an SFU.

### task
Your video call works in the office and at home. A customer in a hospital network sees the other person's name and "connecting…", and then the call fails. The WebSocket for signalling works. Other customers have no problem.

What is the most likely cause?

### choices
1. The SDP is wrong, because the browsers support different video formats
2. The signalling needs HTTP/2
3. There is no working TURN server, and this network blocks direct UDP connections
4. The STUN server is too slow

### why
The signalling has done its work, since the name is there. What fails is the connection between the two, and only in one strict network. That is the case TURN exists for: the data goes through your relay, if necessary over TCP or TLS on port 443, which looks like ordinary web traffic. It is easy to forget, because everything works without it in every network the developers use.

## step which-one
title: Four features, one decision each
kind: predict
minutes: 8
answer: 1

### concept
You have seen all the tools now. In an interview the question is never "what is a WebSocket?" alone. It is "what would you use here, and why?" Go through these questions in this order:

1. **Who is on the other side?** A browser can't speak gRPC. A partner company wants something boring: REST and webhooks. Your own services can speak anything.
2. **Who starts to talk?** Only the client: plain requests. Only the server: SSE, or a webhook between servers. Both, often: a WebSocket, or a bidirectional gRPC stream.
3. **How late may it be?** Minutes: poll. Seconds or less: push.
4. **What may be lost?** If nothing: store first, number everything, and let the client resume. The transport doesn't do that for you, whichever you take.
5. **What does it cost to run?** Open connections need heartbeats, limits, a plan for deploys and a shared channel. Take the simplest tool that is good enough.

| | Browser | Both directions | Comes back by itself | Typed |
|---|---|---|---|---|
| Polling | yes | no | nothing to come back to | no |
| SSE | yes | no | **yes**, with the last id | no |
| WebSocket | yes | **yes** | no, you write it | no |
| gRPC | only through a proxy | **yes** | the channel does, a stream doesn't | **yes** |
| Webhook | no | no | the sender tries again | no |

"WebSocket for everything" is the answer interviewers hear most, and it is rarely the best one.

### interview
I ask who is on the other side, who starts to talk, how fresh the data must be and what may be lost. For server-to-browser updates my default is SSE, for real two-way traffic a WebSocket, between my services gRPC, and to other companies webhooks. I start with the simplest one that meets the requirement, and in all cases I store first and make the client able to resume.

### task
A delivery company builds four things:

- **A.** The customer's page shows where the courier is. It only displays.
- **B.** A chat between the customer and the courier.
- **C.** The order service asks the price service for prices, 3,000 times per second.
- **D.** Restaurants with their own software want to know when an order comes in.

Which choice fits best?

### choices
1. A: WebSocket, B: WebSocket, C: REST, D: WebSocket
2. A: server-sent events, B: WebSocket, C: gRPC, D: webhooks
3. A: gRPC streaming, B: server-sent events, C: gRPC, D: polling
4. A: polling every second, B: WebRTC, C: WebSocket, D: gRPC

### why
A goes in one direction to a browser, so SSE is enough, and it reconnects by itself. B goes both ways, often. C is between your own services, with a high load and a clear contract. D goes to other companies' servers: each of them can receive an HTTP request, and nobody wants to keep a connection to you open. Your favourite may differ in one place, for example a WebSocket for A because the page has one for the chat anyway. Say the reason, and it is a good answer.
