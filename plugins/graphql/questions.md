# GraphQL interview questions

Short model answers. Say them in your own words. Each answer links to what you practised in the lessons.

### 1. What is GraphQL, and how is it different from REST?
GraphQL is a query language and runtime for APIs. There is one endpoint and a typed schema, and the client asks for exactly the fields it needs, so the response has the same shape as the query. REST has many endpoints and the server decides the response shape, which leads to over-fetching (too much data) and under-fetching (too many requests). REST is still simpler for plain CRUD and easier to cache over HTTP.

### 2. What are over-fetching and under-fetching?
Over-fetching: the endpoint returns more fields than the screen needs. Under-fetching: one endpoint is not enough, so the client makes several requests (user, then posts, then comments). GraphQL solves both because the client selects fields and related data in one query.

### 3. What are Query, Mutation and Subscription?
They are the three root operation types. Query reads data, Mutation changes data, Subscription pushes live updates over a long-lived connection (WebSocket or SSE). Top-level mutation fields run one after another; query fields can run in parallel.

### 4. What does `!` mean? Explain `[String]`, `[String!]`, `[String]!`, `[String!]!`.
`!` means non-null. `[String]`: the list and the items can be null. `[String!]`: the list can be null but items cannot. `[String]!`: the list is never null but items can be. `[String!]!`: never null, no null items; the most common choice for lists.

### 5. What is a resolver? What are its four arguments?
A function that returns the value of one field. Arguments: `parent` (the result of the parent field), `args` (the field's arguments), `context` (shared per-request object: DB, current user, loaders), `info` (AST, path, return type). It may return a value, a promise, or throw.

### 6. What is a default resolver?
If a field has no resolver, GraphQL returns `parent[fieldName]` (calling it if it is a function). So you only write resolvers for relations, computed fields and renamed columns.

### 7. What is the context, and why must it be per request?
An object created once per request before execution and passed to every resolver. It holds the authenticated user, DB access and DataLoaders. It must be per request because Node serves many requests at the same time; global state would leak data between users and keep stale caches.

### 8. What are variables and why use them instead of string building?
Values sent separately from the query text as JSON, declared with types like `$id: ID!`. They are type-checked by the server, they prevent injection-style bugs, and the query text stays static, so it can be cached, persisted and used by codegen.

### 9. What are fragments and aliases?
A fragment is a reusable set of fields on a type (`fragment UserCard on User { ... }`), used with `...UserCard`; it avoids repetition and lets components declare their own data needs. An alias renames a field in the response (`alice: user(id: 1)`); it is needed to fetch the same field twice with different arguments.

### 10. Input type vs object type?
`input` types are only for arguments: their fields can be scalars, enums or other inputs, with no resolvers and no arguments. Object `type`s are for output and can have resolvers, arguments and relations.

### 11. How do errors work in GraphQL?
Errors thrown in resolvers are caught; the field becomes null, and an entry is added to the `errors` array with `message`, `locations` (in the query), `path` (in the data) and `extensions` (like `code`). For expected errors I throw `GraphQLError` with a code such as `NOT_FOUND`, `BAD_USER_INPUT`, `UNAUTHENTICATED`, `FORBIDDEN`. Unexpected errors are masked as "Unexpected error." and logged on the server.

### 12. Why does GraphQL return HTTP 200 when there is an error? When does it return 4xx/5xx?
If execution starts, the response can be partially successful, so the server returns 200 and puts failures in `errors` (the `data` key is present). Syntax and validation errors happen before execution: under the GraphQL-over-HTTP spec with `application/graphql-response+json` they return 400 with no `data`. Failed authentication in middleware can return 401, and a server crash returns 500. Clients must always check `errors`, not only the status.

### 13. What is a partial failure, and what is null bubbling?
A partial failure is when some fields fail and others succeed in the same response: the failed field is null and has an error with its path. If the failed field is non-null, the null propagates to the nearest nullable parent; if there is none, `data` becomes null. So I make fields that depend on other services nullable.

### 14. What is the N+1 problem and how do you fix it?
Loading a list is 1 query, then a child resolver (like `Post.author`) runs once per item, making N more queries. Fix: DataLoader batches all keys requested in the same tick into one `WHERE id IN (...)` query and caches them per request. Joins with look-ahead on `info` are another option.

### 15. What are the rules for a DataLoader batch function?
It receives an array of keys and must return a promise of an array with the same length and the same order as the keys, with `null` or an `Error` for missing keys. A new loader is created per request so its cache does not serve stale or other users' data.

### 16. How do you do pagination in GraphQL?
Offset (`limit`/`offset`) is simple and allows jumping to a page but is slow for big offsets and unstable when rows are inserted. Cursor pagination (`first`/`after`) is stable and efficient. The Relay connection spec uses `edges { cursor node }` and `pageInfo { hasNextPage endCursor }`. Always cap the page size.

### 17. Authentication vs authorization in GraphQL?
Authentication (who you are) happens once per request in the context, from the token. Authorization (what you may do) is checked in resolvers or a service layer, often per field, throwing `UNAUTHENTICATED` or `FORBIDDEN`. In NestJS I use guards; directives (`@auth`) or graphql-shield are other options. Hiding a field is not security.

### 18. How do you protect a GraphQL API from expensive or malicious queries?
Depth limits, query cost/complexity analysis (lists multiply cost), max page sizes, alias and token limits, timeouts, rate limiting by cost, and in production persisted queries or an allow-list. These run during validation, before resolvers execute.

### 19. Schema-first vs code-first?
Schema-first: write SDL, then resolvers; great for API design with the frontend, but needs codegen to keep types in sync. Code-first: the schema is generated from code (NestJS `@ObjectType`, `@Field`, `@Resolver`, `@Query`, `@ResolveField`), so types and schema cannot drift.

### 20. How does Apollo Client caching work?
It uses a normalized cache: each object is stored once under `__typename:id`. When a mutation returns an object with its id, every query showing it updates automatically. For list additions or deletions I use `refetchQueries` or a cache `update` function. Fetch policies (`cache-first`, `cache-and-network`, `network-only`) control when it hits the network.

### 21. What is federation?
A way to split one GraphQL API into subgraphs owned by different teams, composed by a router into one supergraph. Entities marked with `@key` can get fields from several subgraphs, resolved via reference resolvers. Good for many teams; a single server is simpler for one team.

### 22. How is caching done on the server side in GraphQL, since it is POST to one URL?
Per-request caching with DataLoader; application caching (Redis) in resolvers or services; response caching by query + variables hash (plugins like Yoga response cache or Apollo cache control hints); and persisted queries sent as GET so CDNs can cache them.

### 23. How do you handle file uploads in GraphQL?
The usual advice: do not upload through GraphQL. Use a mutation that returns a pre-signed URL (S3), upload the file directly, then save the key with another mutation. The multipart request spec (`graphql-upload`) exists but adds complexity and CSRF concerns.

### 24. How would you version a GraphQL API?
Usually you don't create v2. You evolve the schema: add new fields, mark old ones with `@deprecated(reason: "Use fullName")`, watch usage in metrics, and remove them when no client uses them. Adding fields is non-breaking because clients only get what they ask for.
