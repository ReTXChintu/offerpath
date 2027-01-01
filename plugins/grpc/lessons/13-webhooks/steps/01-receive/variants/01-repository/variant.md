Another sender, another scheme. A code hosting service sends events to your build server and signs them like GitHub does:

- `x-hub-signature-256: sha256=<hex>` is the HMAC-SHA256 of the raw body. There is **no time** in it.
- `x-delivery` is the id of this delivery. A repetition has the same id.

Write `createReceiver({ secret, seen, queue })`; it returns the handler `(req, res)`.

- A missing, broken or wrong signature, or no `x-delivery`: 401, and nothing else happens.
- `await seen.claim(id)` is `true` for a new id. A known delivery: 200, and nothing is put into the queue.
- A new one: `await queue.push({ id, event })`, where `event` is the parsed body, then **202**.
- `queue.push` fails: `await seen.release(id)` and 503.

(Since no time is signed, a recorded request can be sent again later. Here only the list of ids protects you, so a real one must keep them for long.)
