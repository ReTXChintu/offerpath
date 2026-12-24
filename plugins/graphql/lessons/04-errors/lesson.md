---
id: errors
title: Errors
order: 4
minutes: 30
interviewWeight: 3
topics: [graphql]
---

## step graphql-error
title: Throwing errors: GraphQLError and extensions.code
kind: code
lang: javascript
check: lib
minutes: 5

### concept
Have you seen a response like this, with **HTTP status 200**?

```json
{
  "errors": [
    {
      "message": "Author not found",
      "locations": [{ "line": 1, "column": 10 }],
      "path": ["createPost"],
      "extensions": { "code": "NOT_FOUND" }
    }
  ],
  "data": null
}
```

This is **normal GraphQL**. The request reached the server, was valid, and **ran**. Then a resolver **threw** an error. In GraphQL, errors that happen *while running resolvers* go into the `errors` array, and the HTTP status stays **200**. The client must look at `errors`, not only at the status code.

The server code that produces it:

```js
import { GraphQLError } from 'graphql';

createPost: (_, { input }, { db }) => {
  const author = db.users.findById(input.authorId);
  if (!author) {
    throw new GraphQLError('Author not found', {
      extensions: { code: 'NOT_FOUND' },     // a machine-readable code for the client
    });
  }
  return db.posts.insert({ ...input });
}
```

**Why is `data` null?** `createPost` returns `Post!` (non-null). It failed, so it cannot be null... GraphQL makes its **parent** null. The parent of a top-level field is `data` itself. So `data: null`. (Lesson "Null bubbling" explains this fully.)

**Common `extensions.code` values** (Apollo and Yoga use these names):

| Code | When |
|---|---|
| `BAD_USER_INPUT` | invalid argument value (empty title, bad email) |
| `UNAUTHENTICATED` | not logged in |
| `FORBIDDEN` | logged in, but not allowed |
| `NOT_FOUND` | (custom, very common) the thing does not exist |
| `INTERNAL_SERVER_ERROR` | unexpected crash (message hidden) |
| `GRAPHQL_PARSE_FAILED` | syntax error in the query |
| `GRAPHQL_VALIDATION_FAILED` | query does not match the schema |

You can add any extra data in `extensions`, for example `{ code: 'BAD_USER_INPUT', field: 'title' }`, so the UI can show the error next to the right input.

NestJS: throwing `NotFoundException` or `BadRequestException` inside a resolver also ends up in this same `errors` array.

In the playground, `GraphQLError` is already available (no import needed).

### interview
For expected errors I throw a GraphQLError with a clear message and a machine-readable code in extensions, like NOT_FOUND or BAD_USER_INPUT. Errors thrown during execution go into the errors array with the path of the failing field, and the HTTP status is still 200 because the request itself was valid. Clients should check the errors array and switch on extensions.code, not on the message text.

### task
Make `createPost` safe:

1. If the author does not exist -> throw `GraphQLError` with message **`Author not found`** and code **`NOT_FOUND`**.
2. If the title is empty or only spaces -> throw message **`Title must not be empty`**, code **`BAD_USER_INPUT`**, and also `field: 'title'` in `extensions`.
3. Otherwise insert the post (as now).

Run shows a good request, a wrong author, and an empty title.

### hints
1. ```js
   if (!db.users.findById(input.authorId)) {
     throw new GraphQLError('Author not found', { extensions: { code: 'NOT_FOUND' } });
   }
   if (!input.title.trim()) {
     throw new GraphQLError('Title must not be empty', { extensions: { code: 'BAD_USER_INPUT', field: 'title' } });
   }
   ```

## step errors-array
title: Reading the errors array (message, locations, path, extensions)
kind: code
lang: graphql
check: lib
minutes: 5

### concept
A GraphQL response is a JSON object with up to 3 keys:

```json
{
  "data":   { ... },     // the result (may be partial, or null)
  "errors": [ ... ],     // only present if something went wrong
  "extensions": { ... }  // optional extra info (tracing, cost ...)
}
```

Each error in `errors` has:

| Key | Meaning |
|---|---|
| `message` | text for the developer (do not show internal details to users) |
| `locations` | `[{ line, column }]` where the failing field is **in your query text** |
| `path` | where in **`data`** the error happened, e.g. `["ghost"]` or `["posts", 2, "author"]` (numbers are list indexes) |
| `extensions` | extra machine-readable info, usually `code` |

So: `locations` points into the **query**, `path` points into the **response**.

**`data` and `errors` can both be present.** That is a *partial* response: some fields worked, some failed. The client shows what it has and handles the errors (for example a small "could not load" box).

Rule of thumb for clients:

- `errors` present and `data` missing -> the request failed **before** running (syntax/validation). Nothing ran.
- `errors` present and `data` present -> it ran; look at each error `path` to see which parts failed.

### interview
A GraphQL response has data, errors and optional extensions. Each error has a message, locations in the query text, a path into the response data with list indexes as numbers, and extensions with a code. Data and errors can appear together, which is a partial response, so the client should render what succeeded and use the path to handle each failure.

### task
Write **one query** with two aliases:

- `alice`: `user(id: "1")` -> `name`
- `ghost`: `user(id: "999")` -> `name` (this user does not exist, so `user` throws `NOT_FOUND`)

Run it and read the result: `data.alice` is there, `data.ghost` is `null`, and the error `path` is `["ghost"]` (the alias!).

### hints
1. ```graphql
   query {
     alice: user(id: "1") { name }
     ghost: user(id: "999") { name }
   }
   ```

## step error-masking
title: Error masking: hide internal errors
kind: code
lang: javascript
check: lib
minutes: 5

### concept
Sometimes a resolver crashes with a normal JavaScript `Error`:

```text
Error: SMTP login failed for mailer@10.0.0.5 (password expired)
```

If this message is sent to the client, you leak internal details (hosts, SQL, file paths) to attackers. So servers **mask** unexpected errors:

| You throw | The client sees |
|---|---|
| `new GraphQLError('Post not found', { extensions: { code: 'NOT_FOUND' } })` | `"Post not found"`, code `NOT_FOUND` (it is **safe**, you wrote it for the client) |
| `new Error('SMTP login failed ...')` or a crash like `undefined is not a function` | `"Unexpected error."`, code `INTERNAL_SERVER_ERROR` |

The real error is **logged on the server** only. In this playground you see it in the **Server log** box (the client never sees it).

How different servers do it:

- **GraphQL Yoga**: masking is on by default (what you see here).
- **Apollo Server**: use the `formatError` option to hide internal messages and log the original error.
- **NestJS**: use `formatError` in `GraphQLModule.forRoot`, or exception filters.

**Rule:** expected, user-facing problems -> `GraphQLError` with a code. Unexpected problems -> let them be masked, log them, alert on them.

### interview
Unexpected errors can contain secrets like hostnames or SQL, so the server should mask them and return a generic "Unexpected error" with code INTERNAL_SERVER_ERROR while logging the real error. Expected errors are thrown as GraphQLError with a safe message and a code, and those pass through. Yoga masks by default; in Apollo Server I do it with formatError.

### task
`publishPost` throws plain `Error`s, so **every** error becomes "Unexpected error." for the client. Run it to see.

Fix the two **expected** errors:

1. post does not exist -> `GraphQLError` **`Post not found`**, code **`NOT_FOUND`**
2. post is archived -> `GraphQLError` **`Cannot publish an archived post`**, code **`BAD_USER_INPUT`**

Leave the **unexpected** SMTP error in `notifySubscribers` as a plain `Error`: it must stay hidden from the client.

### hints
1. Replace `throw new Error('Post not found')` with
   `throw new GraphQLError('Post not found', { extensions: { code: 'NOT_FOUND' } })`, and the same for the archived case with `BAD_USER_INPUT`. Do not touch `notifySubscribers`.

## step partial-failure
title: Partial failure: one field fails, the rest still works
kind: code
lang: javascript
check: lib
minutes: 5

### concept
In REST, one endpoint usually either **works** (200) or **fails** (4xx/5xx). All or nothing.

GraphQL is different. Each field has its **own resolver**. If one resolver fails, GraphQL:

1. puts `null` in **that field** (if the field is nullable),
2. adds an entry to `errors` with the `path` of that field,
3. **keeps going** and returns all the other fields.

This is called a **partial failure** (or partial success). The HTTP status is **200**, because the request was fine; only a part of the data could not be loaded.

Example: a product page loads posts. Each post shows a `rating` from a separate *reviews service*. That service times out for post 2:

```json
{
  "data": {
    "posts": [
      { "title": "GraphQL in 5 minutes", "rating": 4.5 },
      { "title": "REST vs GraphQL",      "rating": null },
      { "title": "DataLoader explained", "rating": 4.8 }
    ]
  },
  "errors": [
    { "message": "Unexpected error.", "path": ["posts", 1, "rating"], "extensions": { "code": "INTERNAL_SERVER_ERROR" } }
  ]
}
```

The page still shows all posts. Only one rating is missing. That is great for users.

**But this only works if the failing field is nullable.** If `rating` is `Float!` (non-null), GraphQL is not allowed to put `null` there, so the null moves **up** to the parent... and up again... (next lesson). With the schema in the starter, the whole response becomes `"data": null` because of one broken rating!

**Design rule:** fields that can fail for reasons outside your control (other services, optional data) should be **nullable**.

### interview
A partial failure means some fields resolve and others fail in the same response. GraphQL sets the failed field to null, adds an error with its path, and still returns the rest of the data with HTTP 200. This only works when the failing field is nullable, so I make fields that depend on other services nullable, and the client renders what it has and uses the error path for the broken part.

### task
Run the starter: `data` is `null`, the whole list is gone, because `rating` is `Float!` and the reviews service fails for post 2.

Fix the **schema** so a failing rating only removes that one rating, and the list of posts still comes back.

(You do not need to change the resolvers.)

### hints
1. Change `rating: Float!` to `rating: Float` (remove the `!`).

## step null-bubbling
title: Null bubbling with non-null (!) fields
kind: code
lang: javascript
check: lib
minutes: 5

### concept
**The rule:** when a **non-null** field (`!`) gets `null` (because its resolver threw, or returned null), GraphQL cannot put null there. So it sets the **parent** to null instead. If the parent is also non-null, it goes up again. It stops at the **first nullable** field. If it reaches the top, **`data` becomes `null`**.

This is called **null propagation** or **null bubbling**. There is still only **one** entry in `errors` (with the path of the field that really failed).

Example schema:

```graphql
type Query { posts: [Post!]! }
type Post  { title: String!  author: User! }
```

`author` fails for post 3 (index 2). Follow the bubble:

```text
posts[2].author  is User!   -> cannot be null -> go up
posts[2]         is Post!   -> cannot be null -> go up
posts            is [..]!   -> cannot be null -> go up
data             (root)     -> data = null
```

One broken author deletes **the whole page**. With different `!` choices:

| Schema | Result when post 3's author fails |
|---|---|
| `posts: [Post!]!`, `author: User!` | `data: null` |
| `posts: [Post]!`, `author: User!` | `posts: [{...}, {...}, null, {...}, {...}]` |
| `posts: [Post!]!`, `author: User` | post 3 is there with `author: null` |

So **`!` is a promise**. If you break it, the null moves up. This is why the user from Lesson 16 got `"data": null` for `createPost: Post!`: the field is at the top level, so its parent is `data`.

**How to choose:**

- `!` for things that always exist: `id`, a required column, a list that is never null (`[T!]!`).
- Nullable for things that can fail or be missing: data from other services, things the user may not have permission to see.
- Many teams prefer "nullable by default" for fields from other services, because it gives better partial results.

### interview
If a non-null field resolves to null or throws, GraphQL cannot return null there, so the null propagates to the nearest nullable parent; if every ancestor is non-null, the whole data becomes null. There is still a single error with the original path. So non-null is a strong promise, and I use it for fields that truly always exist, and keep fields that depend on other services or permissions nullable to get useful partial results.

### task
User 3 (Chen) deleted the account, so `Post.author` throws for post 3. Run the starter: `data` is `null`.

The product team says: **a post must always have an author** (keep `author: User!`), but **one broken post must not hide the other posts**.

Change only the type of `Query.posts` so that just that one post becomes `null` in the list.

### hints
1. Make the **items** of the list nullable, but keep the list itself non-null: `posts: [Post]!`.

## step http-status-codes
title: HTTP status codes: when does GraphQL really fail?
kind: code
lang: javascript
check: lib
minutes: 5

### concept
This is the question everyone asks: *"Why do I get status 200 with an error?"*

A GraphQL request goes through **3 steps**. The status code depends on **where** it fails:

```text
HTTP request
   |
   v
[0] HTTP layer / middleware  -> auth check, body parsing, rate limit ...   fails -> 401 / 403 / 413 / 429 / 500
   |
   v
[1] PARSE     the query text  -> "{ users { name "  (syntax error)         fails -> 400, no data
   |
   v
[2] VALIDATE  against schema  -> "{ users { nmae } }" (unknown field)      fails -> 400, no data
   |
   v
[3] EXECUTE   run resolvers   -> a resolver throws "Author not found"      fails -> 200, data + errors
```

| What happened | Step | HTTP status | Response |
|---|---|---|---|
| All fine | 3 | **200** | `data` |
| A resolver threw (not found, bad input, a service is down) | 3 (execution) | **200** | `data` (partial or null) **and** `errors` |
| Syntax error in the query | 1 (parse) | **400** * | only `errors` (no `data` key) |
| Unknown field, wrong argument type, missing required variable | 2 (validation) | **400** * | only `errors` |
| Not logged in, checked **before** GraphQL runs (middleware/plugin) | 0 | **401** (the server decides) | whatever the server sends |
| Server crashed / context creation failed / bad JSON body | 0 | **500** (or 400 for bad JSON) | error |

\* **400** is what the *GraphQL over HTTP* specification says when the client sends `Accept: application/graphql-response+json` (the new media type). With the old `Accept: application/json`, servers often answer **200** even for these (GraphQL Yoga does; Apollo Server 4 answers 400). Run this lesson to see both.

**The simple rule:**

- `data` key is **present** (even `data: null`) -> execution started -> HTTP **200**. Check `errors`.
- `data` key is **missing** -> the request failed before execution -> usually **4xx/5xx**.

**Why 200 for resolver errors?** Because of partial results: 9 fields worked and 1 failed. Is that a success or a failure? It is both, so the status code cannot describe it. GraphQL puts the detail in `errors` instead.

**Auth:** If the whole API needs a login, many teams check the token in middleware and return **401** before GraphQL runs. If only some fields need a login, throw `UNAUTHENTICATED`/`FORBIDDEN` in those resolvers (200 + errors).

**For clients:** never trust `response.ok` alone. Always check `body.errors`. Apollo Client does this for you (`errorPolicy: 'none' | 'all' | 'ignore'`).

### interview
GraphQL returns 200 whenever execution starts, even if resolvers fail, because the response can be partially successful; the failures are in the errors array with a path. Parse and validation errors happen before execution, there is no data key, and under the GraphQL over HTTP spec with the application/graphql-response+json media type they are 400. Transport-level problems like failed authentication in middleware or a server crash give 401 or 500. So clients must always check the errors array, not just the status code.

### task
The editor has an object `requests`. Fill in each request so it produces the right situation. The playground sends each one to a **real GraphQL Yoga server** (the blog API) with `Accept: application/graphql-response+json`.

| Key | Expected |
|---|---|
| `ok` | 200, data, no errors (already done) |
| `fieldError` | 200, `data` present **and** `errors` (use `user(id: "999")`) |
| `syntaxError` | 400, a parse error (break the syntax, e.g. a missing `}`) |
| `validationError` | 400, a validation error (ask for a field that does not exist) |
| `unauthenticated` | 401: send the header `authorization: 'Bearer wrong-token'` (the server rejects bad tokens before GraphQL runs) |
| `serverCrash` | 500: send the header `'x-simulate-crash': 'yes'` (the server's context function throws) |

### hints
1. ```js
   fieldError: { query: '{ user(id: "999") { name } }' },
   syntaxError: { query: '{ users { name }' },
   validationError: { query: '{ users { nickname } }' },
   unauthenticated: { query: '{ users { name } }', headers: { authorization: 'Bearer wrong-token' } },
   serverCrash: { query: '{ users { name } }', headers: { 'x-simulate-crash': 'yes' } },
   ```
