Write the handler of a small products API behind API Gateway (REST, proxy integration). The checks send four events:

- `GET /health` → **200**, body `{ "status": "ok" }`
- `GET /products?limit=2` → **200**, body: the first 2 products of the `products` array
- `GET /products?limit=abc` → **400**, body `{ "message": "…" }` (`limit` must be a whole number from 1 to 50; without `limit`, return 10 at most)
- `POST /products` → **405**

Remember: `queryStringParameters` is **null** when the URL has no query, and its values are strings. Every response has the `Content-Type: application/json` header and a string body.
