# gRPC, WebSockets and real-time interview questions

Short model answers. Say them in your own words, and link them to something you have built: at work, or here. If this lab is your only practice with gRPC, say that, because the next question will be about running it. The scenario questions have no single right answer: the interviewer wants to hear how you find the cause, how you limit the damage, and what you change so that it doesn't happen again.

## Real-time over HTTP and WebSockets

### 1. Polling, long polling, server-sent events, WebSocket: how do you choose?
I ask how late the news may be and who has to talk. If a minute is fine, I poll, because it is stateless and hard to break. If only the server has news, I use server-sent events: plain HTTP, and the browser reconnects by itself. If both sides talk often, like in a chat, I use a WebSocket and accept the extra work of heartbeats, reconnects and scaling. Long polling is a fallback for networks that block the rest.

### 2. What happens when a WebSocket connection is opened?
The browser sends an HTTP/1.1 GET with `Upgrade: websocket` and a random key. The server answers 101 with a hash made from that key, and from then on the same TCP connection carries frames in both directions. So cookies and the Origin header arrive only in that first request, and it is the only moment in which I can refuse with a normal status code.

### 3. How do you authenticate a WebSocket?
The browser can't set headers on it. So I use the session cookie, or a random ticket that the page gets from a normal authenticated endpoint: it works once and for half a minute. In both cases I check the Origin header, because CORS doesn't protect WebSockets and another site could open a connection with the user's cookie. The check happens once, so I also close the connection when the user signs out.

### 4. Why do you need heartbeats if TCP is reliable?
TCP says nothing when the other side disappears without a goodbye: a phone in a tunnel, a router that restarted. On a quiet connection nobody notices. So the server pings every 30 seconds and terminates a connection that didn't answer the last ping. I use terminate, because close waits for an answer. The pings also keep load balancers from cutting an idle connection.

### 5. What does a good reconnect look like?
Exponential backoff with full jitter: a random wait between zero and a limit that doubles up to about 30 seconds. Without the random part all clients come back in the same second after a deploy. I reset the limit only after a connection was stable for a while, and I don't reconnect at all when the server closed it because the user isn't allowed.

### 6. A connection breaks. How do you make sure that no message is lost or shown twice?
From server to client, each message has an increasing number, and the client says after the reconnect which one it had last. From client to server, each message gets an id from the client and stays in an outbox until the server confirms it. The server remembers the ids, so a repeated message is confirmed but not handled twice. It is at-least-once delivery with idempotent handling.

### 7. How do you scale WebSockets over several servers?
Each server knows only its own connections, so I put a shared channel such as Redis pub/sub between them. A server publishes a message and delivers what it receives from the channel to its own people. It subscribes only to rooms in which it has somebody. Redis pub/sub forgets what nobody received, so the messages are stored with a number first, and the channel is only the fast way.

### 8. Scenario: the memory of your WebSocket server grows for hours, until it is killed. How do you find out why?
I look at what grows together with it. If it is `bufferedAmount` of some connections, slow clients don't read and `send` keeps everything in memory: I drop or replace old values for positions and prices, and disconnect clients above a limit. If it is the number of connections, dead ones aren't removed, and heartbeats are missing. If it is neither, I compare two heap snapshots; typical finds are listeners that are never removed and rooms that are never deleted. Until the fix is out, I limit connections per server and restart one after the other.

### 9. Scenario: after each deploy your API is unusable for two minutes, and then it recovers. The service has 40,000 open WebSockets. What happens, and what do you change?
All clients lose their connection at once, come back at once, authenticate and load their state, and knock the new servers over. Then they fail together and try again together. In the client I add jitter and backoff. On the server I close connections in portions over a few minutes before the process stops, and limit how many new ones are accepted per second. And I make the resume cheap: only what was missed, not the whole state.

### 10. Scenario: messages in your chat sometimes arrive in the wrong order. How do you approach it?
First I find out where the order is lost. Within one connection WebSocket keeps it. So it is either two servers that publish to the channel at the same time, an async handler where a slow step lets a later message overtake, or a client that sorts by its own clock. I give each message a number per room in one place, usually the database, and the client sorts by that and asks for a missing number. I would not use timestamps of the clients, because their clocks are wrong.

## Protocol Buffers

### 11. Why is protobuf smaller and faster than JSON, and what do you pay for it?
Names aren't sent, only field numbers, and small integers take one byte. Parsing is simple, because each field says its type and length. The price is that nobody can read it without the schema: debugging needs a tool, and each consumer needs the `.proto`. For a public API or a small project JSON is often the better choice.

### 12. How do you change a schema without breaking old clients?
Field numbers never change and are never used again. I add fields with new numbers, and when I delete one, I reserve its number and its name. I don't change types in place: a new field is added beside the old one, both are written for a while, then the old one goes. A tool like `buf breaking` checks that in CI.

### 13. How do you tell 0 from "not set"?
In proto3 a normal field with its default value isn't sent, so the receiver can't. For partial updates I mark the field as `optional`, which gives it presence. Lists and maps have no presence, so there I use a field mask or wrap the list in a message.

### 14. Scenario: somebody removed a field and used its number for a new one. It has been in production for a day. What do you do?
Old and new messages are mixed now, and they are read wrongly without an error, so I act at once. I stop the writers of the new version, or roll them back, before I repair anything. Then I find out where old messages can still be: queues, caches, stored blobs, apps on phones. The new field gets a number of its own, and the old number is reserved. Stored data from that day has to be checked, if possible with a marker like the writer's version or the time. After that, a breaking-change check goes into CI, because a review didn't catch it.

## gRPC

### 15. When do you use gRPC, and when REST?
gRPC between my own services: a typed contract in one file, small messages, streaming, deadlines built in. REST for browsers, partners and everything that should be easy to try with curl and to cache. Often both: REST or GraphQL at the edge, gRPC behind it.

### 16. Which kinds of calls does gRPC have?
Unary, server streaming, client streaming and bidirectional streaming. I use server streaming to follow something or to export a lot, client streaming for uploads, and bidirectional when the client has to steer a running stream. Each call ends with exactly one status, so the other side can tell "finished" from "broken off".

### 17. Why does every call need a deadline, and what happens to it in a chain of services?
Without one the client waits for ever, and one slow service blocks all its callers. The remaining time travels with the request. Each service passes it on, so nobody works on an answer that no one waits for, and a cancel goes the same way. After DEADLINE_EXCEEDED on a write I don't know whether it happened, so the request needs an idempotency key before I retry it.

### 18. What may be retried?
Calls that are idempotent, on UNAVAILABLE, a few times with exponential backoff, and with one time limit over all attempts. I configure that per method in the service config. INTERNAL and INVALID_ARGUMENT aren't retried, because the next attempt gives the same answer. And only one layer retries, or the attempts multiply.

### 19. Why does a normal load balancer do a bad job with gRPC?
A client keeps one HTTP/2 connection and sends all calls through it. A layer 4 balancer decides once per connection, so one server gets all the work. I need a proxy that balances single calls, like Envoy, or a client that connects to all servers and takes turns, with a headless service in Kubernetes.

### 20. What do interceptors do?
They are middleware for calls, on the client and on the server. On the server one interceptor checks the token for all methods, streams too, so a new method is closed by default. On the client one adds the token and a request id to each call. Metrics and logs are the other usual use.

### 21. Scenario: you have scaled a gRPC service from 2 to 6 pods, and the response times haven't changed. Where do you look?
At the calls per pod. I expect that two are busy and four do nothing, because the clients keep their old connections. If so, I restart the clients one by one to spread the load for now. Then I fix the cause: round robin in the client with a headless service, or a proxy that balances calls, and a maximum connection age on the server. If the calls are spread evenly, the pods aren't the limit, and I look at what they share: the database, a lock, another service.

### 22. Scenario: a service shows DEADLINE_EXCEEDED for 3% of its calls, and its own dashboard says that everything is fast. How can both be true?
The dashboard measures the handler, the client measures everything. In between are the connection, queues and retries. I follow one slow call with a trace id. Usual causes are: the call waits in the client, because the connection was silently dead and no keepalive noticed it; the event loop of the server is blocked, so the handler starts late but is fast; the limit of parallel streams is reached; or the deadline was nearly used up before the call was made. For each of them there is a number to look at: event loop delay, calls in flight, and the remaining time when a call arrives.

### 23. Can you call gRPC from a browser?
Not directly, because page scripts can't read HTTP/2 trailers, and gRPC puts its status there. So there is a translator: a JSON gateway, gRPC-Web with a proxy, or Connect, where a unary call is a plain POST with JSON. The gateway maps the status codes and passes on the token, the deadline and the cancellation.

## Webhooks and WebRTC

### 24. Scenario: customers say that your webhook receiver sometimes books a payment twice. How do you fix it?
Webhooks arrive at least once, so a second copy is normal and my code has to expect it. I check whether the events have the same id. If so, I store the id with a unique constraint before the work, in the same transaction as the booking if I can, and answer 200 to the copy. I also look at why there are so many copies: probably the handler does the whole work before it answers, and the sender gives up waiting. So it should only verify the signature, put the event into a queue and answer. Then I find the payments that were booked twice and correct them.

### 25. What is WebRTC, and what do you need around it?
A direct connection between browsers for audio, video and data, mostly over UDP. I need a signalling channel, often a WebSocket, through which both sides exchange their descriptions, a STUN server so that they learn their public addresses, and a TURN server as a relay for networks that block direct connections. With many people in a call, a media server (SFU) passes the streams on.
