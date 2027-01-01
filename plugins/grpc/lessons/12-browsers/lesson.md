---
id: browsers
title: gRPC and the browser
order: 12
minutes: 25
interviewWeight: 2
topics: [grpc]
---

## step gateway
title: A JSON door to a gRPC service
kind: code
lang: javascript
check: script
minutes: 14

### concept
"Can I call gRPC from the browser?" Not directly. Browsers speak HTTP/2, but JavaScript in a page can't get at its frames, and above all not at the **trailers**, the headers after the body in which gRPC puts its status. So something has to stand in between:

- **A gateway with JSON.** A small server takes a normal POST with JSON and calls gRPC. The page needs nothing but `fetch`.
- **gRPC-Web.** The page sends almost the same bytes as gRPC, and a proxy (Envoy, or a middleware in the server) translates. Unary calls and server streaming work, client streaming doesn't.
- **Connect.** A newer protocol with libraries for browsers and for Node. A unary call is a plain POST with JSON or protobuf, so you can use it with curl and see it in the network tab. The same server also answers gRPC and gRPC-Web.

Here you write a small gateway, and its unary calls follow **Connect's** rules, because they are well thought out. The path is the full name of the method, an error is JSON with the code in lower case, and the gRPC status becomes an HTTP status:

| gRPC | HTTP | | gRPC | HTTP |
|---|---|---|---|---|
| `INVALID_ARGUMENT`, `FAILED_PRECONDITION` | 400 | | `RESOURCE_EXHAUSTED` | 429 |
| `UNAUTHENTICATED` | 401 | | `INTERNAL`, `UNKNOWN` | 500 |
| `PERMISSION_DENIED` | 403 | | `UNAVAILABLE` | 503 |
| `NOT_FOUND` | 404 | | `DEADLINE_EXCEEDED` | 504 |
| `ALREADY_EXISTS`, `ABORTED` | 409 | | | |

A gateway must also pass on what isn't in the body: the **token**, the **time limit**, and the fact that the user has **left**.

### interview
Browsers can't read HTTP/2 trailers, and gRPC puts its status there, so there is always a translator: a JSON gateway, gRPC-Web with a proxy, or Connect, which I like for new projects because a unary call is a plain POST with JSON. The gateway maps status codes, and it forwards the token, the deadline and the cancellation.

### task
Write `createGateway(orders)`; it returns the handler `(req, res)`. `orders` is a gRPC client with `GetOrder({ id })` and `CreateOrder({ customer, totalCents })`.

- `POST /shop.v1.Orders/GetOrder` and `…/CreateOrder` with a JSON body: 200 and the reply as JSON.
- An error from gRPC: the HTTP status from the table and `{ "code": "not_found", "message": "…" }`. The code is the gRPC name in lower case, the message its `details`.
- Every other path, also other methods of the client: 404 with the code `unimplemented`. No POST: 405.
- A body that isn't JSON: 400 with the code `invalid_argument`. gRPC isn't called.
- The header `authorization` goes on as metadata. The header `connect-timeout-ms` is the time limit; without it the limit is 10 seconds.
- The browser leaves: cancel the call.

### hints
1. A fixed table from path to method name keeps everything else out.
2. `grpc.status` works in both directions: it also gives you the name for a number.
3. The client method returns the call, and a call can be cancelled. The response's `close` event comes after a normal end too; a cancel does no harm then.

## step grpc-web
title: The status at the end
kind: code
lang: javascript
check: script
minutes: 11

### concept
What does a gRPC message look like on the wire? Each one has **five bytes** in front:

```text
| flags: 1 byte | length: 4 bytes, highest first | the message |
```

The flags say whether the message is compressed. In real gRPC the status comes after all messages, in the HTTP/2 trailers. A browser can't see those, so **gRPC-Web** puts the trailers into the body, as one last frame with the flag `0x80`:

```text
00 00 00 00 04  0a 02 6f 31                    a message with 4 bytes
80 00 00 00 0f  grpc-status:0\r\n              the trailers, as text
```

So a browser client reads frames from a stream of bytes, exactly as you read events in server-sent events: the network cuts anywhere, also in the middle of the length.

The **HTTP status is 200 even when the call failed**. Somebody who only looks at that sees success in the log. And a body that ends without the trailers frame broke off on the way: you don't know the status, so it is an error.

### interview
A gRPC message is framed with one byte of flags and four bytes of length. The status comes in the trailers, after the body, so that a stream can still fail at the end. gRPC-Web moves the trailers into a last frame of the body, because browsers can't read them. That's why the HTTP status of a failed gRPC call is still 200, and monitoring has to look at grpc-status.

### task
Write the async generator `readGrpcWeb(body)`. `body` is an async iterable of byte chunks (`Uint8Array`), cut at any place.

- Yield the bytes of each message as soon as it is complete.
- The frame with the flag `0x80` has the trailers as lines `name:value`. `grpc-status` 0 ends the generator.
- Another status: throw an `Error` with `grpc-message` as its message and the number in `code`. The message is percent-encoded, like a part of an address.
- The body ends without a trailers frame: throw an `Error` with the `code` **14** (`UNAVAILABLE`).

### hints
1. Put new bytes behind what is left over, and then take out frames as long as there is a whole one. Two questions decide that: are the five bytes there, and is the message there?
2. A `DataView` or a `Buffer` reads four bytes as one number, with the highest byte first.
3. An empty message is a frame with the length 0. It counts.
