---
id: api-design
title: API design
order: 6
minutes: 15
interviewWeight: 2
topics: [graphql]
---

## step pagination
title: Pagination: offset vs cursor (Relay connections)
kind: code
lang: javascript
check: lib
minutes: 5

### concept
Never return a list of 1 million rows. Paginate. Two styles:

**1. Offset pagination** (`limit` + `offset`, or page numbers)

```graphql
posts(limit: 10, offset: 20): [Post!]!
```

- Easy, and you can jump to "page 7".
- **Problems:** big offsets are slow (the DB still reads and skips 100 000 rows), and if new rows are inserted while you page, you get **duplicates or missing items**.

**2. Cursor pagination** ("give me 10 items **after** this one")

A *cursor* is an opaque string (often base64 of the id or the sort value) that points at one item. The next page starts **after** that cursor, so new rows do not shift it. Good for infinite scroll and big tables. You cannot jump to page 7.

**Relay connection spec** (the standard shape for cursor pagination):

```graphql
type Query {
  postsConnection(first: Int!, after: String): PostConnection!
}
type PostConnection {
  edges: [PostEdge!]!
  pageInfo: PageInfo!
  totalCount: Int!
}
type PostEdge {
  cursor: String!     # the cursor of THIS item
  node: Post!         # the item itself
}
type PageInfo {
  hasNextPage: Boolean!
  endCursor: String   # cursor of the last item in this page -> send it as "after" next time
}
```

Client flow:

```graphql
{ postsConnection(first: 2) { edges { node { title } } pageInfo { hasNextPage endCursor } } }
# then
{ postsConnection(first: 2, after: "Y3Vyc29yOjI=") { ... } }
```

Backward paging uses `last` + `before` + `hasPreviousPage` + `startCursor`.

Why `edges` and not just a list? The edge can carry data about the **relationship** (e.g. `joinedAt` on a friends list), not only about the node.

Always set a **maximum page size** (`first <= 20`), or a client can still ask for everything.

In SQL: `WHERE id > :afterId ORDER BY id LIMIT :first + 1` (load one extra row to know if there is a next page).

### interview
Offset pagination is simple and supports jumping to a page, but large offsets are slow and inserts cause duplicates or skipped items. Cursor pagination returns items after an opaque cursor, which is stable and efficient with an indexed WHERE clause. In GraphQL the common standard is the Relay connection: first/after arguments, edges with cursor and node, and pageInfo with hasNextPage and endCursor. I always cap the page size.

### task
Write the resolver `Query.postsConnection(first, after)`:

1. If `first` is less than 1 or more than 20 -> throw `GraphQLError` with code **`BAD_USER_INPUT`**.
2. Take all posts (`db.posts.all()`, ordered by id). If `after` is given, start **after** the post whose id is `fromCursor(after)`.
3. Take `first` posts. Each edge is `{ cursor: toCursor(post.id), node: post }`.
4. `pageInfo.hasNextPage`: are there more posts after this page? `pageInfo.endCursor`: cursor of the last edge (or `null`).
5. `totalCount`: number of all posts.

`toCursor(id)` and `fromCursor(cursor)` are ready to use.

### hints
1. ```js
   const all = db.posts.all();
   const start = after ? all.findIndex((p) => p.id === fromCursor(after)) + 1 : 0;
   const page = all.slice(start, start + first);
   const edges = page.map((p) => ({ cursor: toCursor(p.id), node: p }));
   return {
     edges,
     totalCount: all.length,
     pageInfo: { hasNextPage: start + first < all.length, endCursor: edges.length ? edges[edges.length - 1].cursor : null },
   };
   ```

## step auth
title: Authentication vs authorization (field-level auth)
kind: code
lang: javascript
check: lib
minutes: 5

### concept
Two different words:

| | Question | Where in GraphQL |
|---|---|---|
| **Authentication** (authn) | *Who are you?* | In the **context** function: read the token, find the user, put `currentUser` in context. Do not throw here for public APIs; just set `null`. |
| **Authorization** (authz) | *Are you allowed to do this?* | In **resolvers** (or in a service layer / directive / NestJS guard), per field or per operation. |

**Field-level authorization:** in GraphQL one query can touch many types, so access is checked **per field**:

```js
User: {
  email: (user, _, { currentUser }) => {
    if (!currentUser) throw new GraphQLError('You must be logged in', { extensions: { code: 'UNAUTHENTICATED' } });
    if (currentUser.id !== user.id && currentUser.role !== 'ADMIN')
      throw new GraphQLError('Not allowed to see this email', { extensions: { code: 'FORBIDDEN' } });
    return user.email;
  },
},
```

If Bob asks for everybody's email, he gets his own email, `null` for the others, and a `FORBIDDEN` error for each (partial result, HTTP 200). That is why protected fields are usually **nullable**.

Codes: **`UNAUTHENTICATED`** = not logged in (like HTTP 401). **`FORBIDDEN`** = logged in but not allowed (like HTTP 403).

Other ways to organise it:

- **Schema directives**: `email: String @auth(requires: ADMIN)`.
- **NestJS**: `@UseGuards(GqlAuthGuard)` on a resolver, with `GqlExecutionContext.create(ctx).getContext().req` inside the guard; `@Roles('ADMIN')` + a roles guard.
- **graphql-shield**: a permissions layer as a separate rule map.
- Best practice: keep the real rules in the **business layer** (services), so REST and GraphQL share them.

Remember: **hiding a field from the schema is not security**. Every resolver that returns sensitive data must check access.

### interview
Authentication identifies the user, and in GraphQL I do it once per request in the context function from the token. Authorization decides what that user may do, and I check it in resolvers or a service layer, often per field, because one query can touch many types. I throw UNAUTHENTICATED when there is no user and FORBIDDEN when the user lacks permission, and I keep protected fields nullable so the rest of the query still returns. In NestJS I would use guards, and directives or graphql-shield are other options.

### task
`context.currentUser` is already set for you from `Authorization: Bearer <token>` (`token-alice` is an ADMIN, `token-bob` and `token-chen` are USERs).

1. `Query.me`: if there is no current user -> `UNAUTHENTICATED` error (`You must be logged in`). Else return the user.
2. `User.email`: only the user **themself** or an **ADMIN** can see it. Not logged in -> `UNAUTHENTICATED`; otherwise -> `FORBIDDEN` (`Not allowed to see this email`).
3. `Mutation.deleteUser(id)`: not logged in -> `UNAUTHENTICATED`; not ADMIN -> `FORBIDDEN`; else delete with `db.users.delete(id)` and return the result (true/false).

### hints
1. Write a small helper at the top:
   ```js
   function requireUser(currentUser) {
     if (!currentUser) throw new GraphQLError('You must be logged in', { extensions: { code: 'UNAUTHENTICATED' } });
     return currentUser;
   }
   ```
   Then in `email`: `const me = requireUser(currentUser); if (me.id !== user.id && me.role !== 'ADMIN') throw ... FORBIDDEN`.

## step depth-limits
title: Query depth and complexity limits
kind: code
lang: javascript
check: lib
minutes: 5

### concept
The client writes the query. A bad client can write a **huge** one:

```graphql
{ posts { author { posts { author { posts { author { posts { title } } } } } } } }
```

Each level multiplies the work. A few such requests can take down your server (a denial-of-service attack). REST does not have this problem, because the server decides the response.

**Defences** (use several):

| Defence | Idea |
|---|---|
| **Depth limit** | Reject queries deeper than N levels (e.g. 7). Libraries: `graphql-depth-limit`, GraphQL Armor. |
| **Complexity / cost analysis** | Give each field a cost; lists multiply by their page size (`first: 50` = x50). Reject if the total is over a budget. Library: `graphql-query-complexity`. GitHub's API does this. |
| **Pagination limits** | `first` must be <= 50, never unbounded lists. |
| **Limit aliases and tokens** | Stop `a1: user(id:1) a2: user(id:2) ... a1000: ...` (alias abuse). |
| **Persisted queries / allow-list** | In production, only accept queries the server already knows (by hash). Strongest defence for your own apps. |
| **Timeouts and rate limits** | Per request and per client (rate limit by cost, not by request count). |
| **Introspection off in production** | Optional; hides the schema from scanners (security by obscurity, not real protection). |

These checks run in the **validation** step, before any resolver runs. So a rejected query costs almost nothing, and the response is a validation error (HTTP 400 with the new media type).

**Depth** counts nested selection levels. `{ users { name } }` has depth 2 (`users` = 1, `name` = 2).

### interview
Because clients control the query shape, a malicious client can send deeply nested or very wide queries that overload the server. I protect against that with depth limits, cost or complexity analysis where list fields multiply the cost, max page sizes, alias limits, timeouts and rate limiting, and for first-party apps persisted queries or an allow-list. These checks run during validation, before any resolver executes.

### task
Write `depthOf(selectionSet)`: the depth of a query, given the **selection set** (the `{ ... }` part) from the GraphQL AST.

- A selection set is `{ selections: [...] }`.
- Each selection has a `kind`:
  - `'Field'`: counts **1** level, plus the depth of its own `selectionSet` (if it has one).
  - `'InlineFragment'` (`... on Post { }`): does **not** add a level; use the depth of its `selectionSet`.
- The depth of a selection set is the **maximum** over its selections. An empty one is 0.

The playground plugs your function into a real validation rule: queries deeper than **4** are rejected with code `DEPTH_LIMIT`.

### hints
1. Recursion:
   ```js
   function depthOf(selectionSet) {
     if (!selectionSet) return 0;
     let max = 0;
     for (const sel of selectionSet.selections) {
       const d = sel.kind === 'Field' ? 1 + depthOf(sel.selectionSet) : depthOf(sel.selectionSet);
       max = Math.max(max, d);
     }
     return max;
   }
   ```
