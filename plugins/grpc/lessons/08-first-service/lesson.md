---
id: first-service
title: A gRPC service
order: 8
minutes: 23
interviewWeight: 3
topics: [grpc]
---

## step service
title: Your first service
kind: code
lang: javascript
check: script
minutes: 11

### concept
**gRPC** is a function call over the network with a contract. The `.proto` file now also says what can be called:

```proto
service Posts {
  rpc GetPost (GetPostRequest) returns (Post);
}
```

Compared with REST: there are no paths and verbs to design, both sides get their types from one file, messages are small, and everything runs over **HTTP/2**, where many calls share one connection. The price: you can't call it from a browser directly or read it with your eyes, and every client needs the `.proto`. So gRPC is usually found **between services**, with REST or GraphQL at the edge.

In Node there are two ways to use a `.proto`. You can generate code from it (typed, the usual way with TypeScript), or load it while the program runs. This lab loads it, with `@grpc/proto-loader`:

```js
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';

const definition = protoLoader.loadSync('posts.proto', OPTIONS);
const { blog } = grpc.loadPackageDefinition(definition);

const server = new grpc.Server();
server.addService(blog.v1.Posts.service, {
  GetPost(call, callback) {
    callback(null, { id: call.request.id, title: 'Hello' });
  },
});
server.bindAsync('0.0.0.0:50051', grpc.ServerCredentials.createInsecure(), (error, port) => { … });
```

A **unary** handler gets a `call` with the `request`, and answers through the callback: an error, or `null` and the reply.

The options decide what you get in JavaScript. `longs: String` is the important one. A 64-bit number doesn't fit into a JavaScript number above 2⁵³, and without it the value is quietly rounded or arrives as an odd object. `enums: String` gives names instead of numbers, `defaults: true` fills in fields that weren't sent.

### interview
gRPC gives me a typed contract, small binary messages and streaming over HTTP/2, so I like it between services. I keep REST or GraphQL for browsers and for partners, because gRPC needs a proxy for browsers and isn't readable without the schema. In Node I use grpc-js, either with generated code or with proto-loader, and I read 64-bit integers as strings.

### task
**orders.proto**: the messages are there. Add the service `Orders` with two unary methods: `GetOrder` takes a `GetOrderRequest`, `CreateOrder` takes a `CreateOrderRequest`, and both return an `Order`.

**server.js**: finish `startServer(store)`.

- Load `orders.proto` with the `OPTIONS` and serve both methods. `await store.get(id)` and `await store.create({ customer, totalCents })` return an order.
- Listen on `127.0.0.1` with port `0`, so that the system picks a free one.
- Return a promise of `{ server, port }`, which resolves when the server is ready.

### hints
1. The loaded package is a tree that follows the dots in the package name. At the end of it is the client class, and its `service` property is what the server wants.
2. The handlers may be `async`. They still have to call the callback; a returned value goes nowhere.
3. `bindAsync` takes a callback with the error first and the port second, so it is easy to wrap into a promise.

## step errors
title: Say what went wrong
kind: code
lang: javascript
check: script
minutes: 12

### concept
gRPC has its own short list of **status codes**. HTTP's 404 or 409 don't exist here. The code is for the **program** that called you: it decides whether to try again, to ask the user, or to give up. These are the ones you need most:

| Code | Means | Should the caller try again? |
|---|---|---|
| `INVALID_ARGUMENT` | the request is wrong, whatever the state is | no |
| `NOT_FOUND` | there is no such thing | no |
| `ALREADY_EXISTS` | it is there already | no |
| `FAILED_PRECONDITION` | not possible in the current state | not until the state changes |
| `PERMISSION_DENIED`, `UNAUTHENTICATED` | not allowed; we don't know you | no; after signing in |
| `RESOURCE_EXHAUSTED` | a limit was reached | later |
| `UNAVAILABLE` | not reachable at the moment | **yes**, with backoff |
| `DEADLINE_EXCEEDED` | the time was over | careful: it may have happened |
| `INTERNAL` | a bug on our side | no |

A handler reports an error by giving the callback an object with `code` and `details`.

Two traps in Node:

- **An `async` handler that throws.** grpc-js doesn't wait for your promise. Nobody calls the callback, and the client waits until its deadline. So wrap every handler once, in one place.
- **Foreign errors.** If you pass every caught error on, its message reaches the caller: table names, addresses, parts of a query. And grpc-js takes its `code` property. MongoDB's duplicate key error has the code 11000, which is no gRPC status at all. Only errors that **you** made for the caller may go out.

### interview
I map domain errors to gRPC status codes in one wrapper around all handlers: INVALID_ARGUMENT, NOT_FOUND, FAILED_PRECONDITION and so on. Everything unexpected becomes INTERNAL with a neutral text, and the real error goes to the log. The difference between FAILED_PRECONDITION and UNAVAILABLE matters, because clients retry only the second one.

### task
Write `createHandlers(store)` for `GetOrder` and `CancelOrder`, with the wrapper `unary(fn)` around both. `fn(request)` is async: it returns the reply, or throws a `StatusError`.

| Case | Code |
|---|---|
| the `id` is empty (both methods) | `INVALID_ARGUMENT` |
| there is no such order (`store.get` gives `undefined`) | `NOT_FOUND` |
| cancel an order with the status `DELIVERED` | `FAILED_PRECONDITION` |
| the store throws an error with `name` `'ConnectionError'` | `UNAVAILABLE`, details `The order store is not reachable.` |
| anything else is thrown | `INTERNAL`, details `Something went wrong.` |

For the last two rows write the original error to `console.error`. `store.cancel(id)` returns the cancelled order.

### hints
1. `instanceof` is the safe question: is it an error that I made for the caller? A `code` property alone proves nothing.
2. Both methods begin with the same two questions. One small function that returns the order or throws saves you from writing them twice.
