---
id: http
title: HTTP without a framework
order: 6
minutes: 17
interviewWeight: 2
topics: [node, node.js, http, rest, api]
---

## concept
Express, Fastify and NestJS all sit on top of Node's own `node:http` module. Knowing what they do for you (routing, body parsing, JSON responses, status codes) helps you debug them and answer "what does Express actually do?" in an interview.

The checks start your server on a free port (port 0) and send real requests with `fetch`.

## step health
title: A server, a route and a 404
kind: code
lang: javascript
check: script
minutes: 5

### concept
```js
import http from 'node:http';

const server = http.createServer((req, res) => {
  // req: the request (an IncomingMessage, a Readable stream)
  // res: the response (a ServerResponse, a Writable stream)
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('hello');
});
server.listen(3000);
```

- `req.method` is `'GET'`, `'POST'`, …; `req.url` is the path **and** the query string (`/users?page=2`).
- `res.writeHead(status, headers)` (or `res.statusCode = …` and `res.setHeader(…)`) sets the status and headers; `res.end(body)` sends the body and finishes.
- Every request must end with `res.end()`, on every path, or the client waits until it times out.
- There is no `res.json()`: you `JSON.stringify` yourself and set `Content-Type: application/json`.

### interview
Under every Node framework is the http module: createServer gets a request and a response for each call. I read the method and URL from the request, set the status and headers, and must end the response on every path. Frameworks add routing, body parsing and helpers like res.json on top of exactly this.

### task
`buildServer()` returns an `http.Server` (not listening; the check calls `listen`). Make it answer:

- `GET /health` → status **200**, JSON body `{"status":"ok"}`, header `Content-Type: application/json`;
- anything else → status **404**, JSON body `{"error":"Not found"}` (also JSON).

### hints
1. Look at the method and the URL of the request, and send a different status and body for the health route.
2. A small helper that takes the response, a status and an object, writes the status with the JSON content type, and ends with the stringified object keeps both paths short.

## step json-body
title: Reading a JSON body by hand
kind: code
lang: javascript
check: script
minutes: 6

### concept
Without a framework there is **no `req.body`**. The request body is a **stream**: it arrives in chunks, and you collect them:

```js
async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}
```

Then `JSON.parse` it, inside `try/catch`, because clients send broken JSON.

Two things every real body parser (like `express.json()`) does:

- **a size limit**: stop and answer **413 Payload Too Large** when the body gets too big, so one client can't fill your memory;
- **clear errors**: invalid JSON → **400 Bad Request**; JSON that is valid but missing a required field → **400** (or **422**) with a message that says which field.

A create returns **201 Created**, the new item, and a `Location` header pointing to it.

### interview
Without a framework the body is a stream, so I collect the chunks, concatenate them and parse the JSON in a try-catch. I enforce a size limit and answer 413 when it's exceeded, 400 for invalid JSON or missing fields, and 201 with a Location header for a successful create. That's what express.json and a validation layer do for me normally.

### task
Extend the server with notes kept in memory:

- `POST /notes` with `{"text":"…"}` → **201**, body `{"id":1,"text":"…"}` (ids count from 1), header `Location: /notes/1`;
- invalid JSON → **400** `{"error":"Invalid JSON"}`;
- `text` missing, not a string or only spaces → **400** `{"error":"text is required"}`;
- a body over **10 000 bytes** → **413** `{"error":"Body too large"}`;
- `GET /notes` → **200** with the list.

Everything else stays as it was. Each call of `buildServer()` starts with an empty list.

### hints
1. Collect the request's chunks with a for await loop, keep a running byte count, and stop with 413 as soon as it passes the limit.
2. Parse the text inside a try-catch for the 400. Then check the text field's type and whether it is empty after trimming, before you store the note with the next id.

## step routes
title: Route parameters, query strings and 405
kind: code
lang: javascript
check: script
minutes: 6

### concept
**Route parameters.** `/notes/42` has the id in the path. Without a framework you match it yourself, for example with a regular expression, and convert the string to a number.

**Query strings.** `req.url` contains the query too. Parse it with the WHATWG `URL` class: `new URL(req.url, 'http://localhost')` gives `.pathname` (`/notes`) and `.searchParams.get('limit')`. (The base is needed because `req.url` is only a path.)

**Status codes a router should get right:**

- **404**: the resource (or route) doesn't exist;
- **405 Method Not Allowed**: the path exists, but not with this method. Send an **`Allow`** header listing the methods it does accept (`Allow: GET, DELETE`);
- **204 No Content**: a successful delete, with an empty body.

### interview
For a framework-free router I parse req.url with the URL class to get the pathname and query parameters, and match path parameters with a pattern. A known path with the wrong method gets 405 with an Allow header, an unknown resource gets 404, and a successful delete gets 204 with no body.

### task
Keep the notes from the last step (they are in the starter), and add:

- `GET /notes?limit=2` → only the first 2 notes (no `limit` = all; ignore a limit that is not a positive whole number);
- `GET /notes/:id` → **200** with the note, or **404** `{"error":"Not found"}`;
- `DELETE /notes/:id` → **204** with an empty body, or **404**;
- any other method on `/notes/:id` → **405** `{"error":"Method not allowed"}` with header `Allow: GET, DELETE`.

### hints
1. Build a URL object from the request's url and a base, then route on its pathname. Read the limit from its search parameters.
2. Match the single-note path with a regular expression that captures the digits after the slash. Inside that branch, decide by method; the last branch is the 405 with the Allow header.
