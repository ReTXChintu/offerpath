---
id: basics
title: Basics
order: 1
minutes: 40
interviewWeight: 3
topics: [graphql]
---

## step what-is-graphql
title: What is GraphQL? (vs REST)
kind: code
lang: graphql
check: lib
minutes: 5

### concept
**GraphQL is a query language for your API.** The client sends a small text (a *query*) that says exactly which data it wants. The server answers with JSON in the **same shape** as the query.

GraphQL is **not a database**. It sits in front of your databases and services, like a REST API does.

**REST** has many URLs, and the server decides what each URL returns:

```text
GET /users/1          -> the whole user (maybe 30 fields, you need 2)   = over-fetching
GET /users/1/posts    -> second request                                  = under-fetching
GET /posts/7/comments -> third request ...
```

**GraphQL** has **one URL** (usually `POST /graphql`). The client asks for everything it needs in one request:

```graphql
query {
  user(id: "1") {
    name
    posts { title }
  }
}
```

```json
{ "data": { "user": { "name": "Alice Smith", "posts": [{ "title": "REST vs GraphQL" }] } } }
```

Three big ideas:

| Idea | Meaning |
|---|---|
| One endpoint | All requests go to `POST /graphql`. The query text says what you want. |
| Client picks fields | No over-fetching (too much data) and no under-fetching (too many requests). |
| Typed schema | The server publishes a schema: every type and field, with its type. Tools can check queries **before** they run, and give autocomplete. |

The HTTP request is plain JSON:

```json
POST /graphql
Content-Type: application/json

{ "query": "query { users { name } }", "variables": {} }
```

**When is REST better?** Simple CRUD APIs, file upload/download, and strong HTTP caching (a CDN caches GET URLs easily; GraphQL uses POST to one URL, so caching needs more work).

Look at the **Schema** panel next to the editor. It shows the blog API that the client lessons use.

### interview
GraphQL is a query language and runtime for APIs. The server exposes one endpoint and a strongly typed schema, and the client asks for exactly the fields it needs, so we avoid over-fetching and under-fetching. The response has the same shape as the query. I would pick REST for simple CRUD or when HTTP caching matters a lot, and GraphQL when many clients need different shapes of related data.

### task
The starter asks for the `id` of every user. **Change it** so it asks for each user's `name` and `email` only (remove `id`).

Press **Run** to see the response, then **Check**.

### hints
1. Inside `users { ... }` list the field names you want, one per line: `name` and `email`. Remove `id`.

## step schema-and-types
title: The schema (SDL): types, scalars, ! and lists
kind: code
lang: graphql
check: lib
minutes: 5

### concept
The **schema** is the contract between client and server. We write it in **SDL** (Schema Definition Language).

```graphql
"A person who writes posts."      # a description (shows in tools)
type User {                        # an object type
  id: ID!                          # field name : field type
  name: String!
  age: Int                         # no ! = this can be null
  posts: [Post!]!                  # a list of Post
}

type Query {                       # the entry point for reading
  users: [User!]!
  user(id: ID!): User              # a field can have arguments
}
```

**The 5 built-in scalars** (scalar = a single value, a leaf of the tree):

| Scalar | Meaning | Example |
|---|---|---|
| `Int` | whole number (32-bit) | `42` |
| `Float` | decimal number | `19.99` |
| `String` | text | `"hello"` |
| `Boolean` | true / false | `true` |
| `ID` | a unique id, sent as a string | `"42"` |

You can add your own scalars too (`scalar DateTime`).

**`!` means non-null**: the server promises the value is never `null`. No `!` means it *can* be null.

**Lists** use `[ ]`. The `!` can be on the item, on the list, or both. Learn this table, it is a favourite interview question:

| Type | The list itself | Items in the list | Allowed values |
|---|---|---|---|
| `[String]` | can be null | can be null | `null`, `[]`, `["a", null]` |
| `[String!]` | can be null | never null | `null`, `[]`, `["a"]` |
| `[String]!` | never null | can be null | `[]`, `["a", null]` |
| `[String!]!` | never null | never null | `[]`, `["a"]` |

The most common choice for lists is `[T!]!`: "always a list, maybe empty, with no null items".

Special root types: `Query` (read), `Mutation` (write), `Subscription` (real-time). Only `Query` is required.

### interview
The schema is written in SDL and is the contract between client and server. There are five built-in scalars: Int, Float, String, Boolean and ID, and object types made of fields. An exclamation mark means non-null, so `[Post!]!` is a non-null list with non-null items. Query, Mutation and Subscription are the root types where operations start.

### task
A shop sells products. Finish the SDL:

- `Product.name`: text, never null
- `Product.price`: decimal number, never null
- `Product.inStock`: true/false, never null
- `Product.tags`: list of text. The list is never null and has no null items.
- `Product.rating`: decimal number that **can** be null (new products have no rating)
- `Query.products`: a list of `Product`. Never null, no null items.

The resolvers are already written for you. **Run** shows a test query against your schema.

### hints
1. Use `String!`, `Float!`, `Boolean!`, `[String!]!`, `Float` (no `!`) and `[Product!]!`. An empty `type Query { }` is not allowed, so add the `products` field.

## step first-query
title: Your first query and nested fields
kind: code
lang: graphql
check: lib
minutes: 5

### concept
A query is a **tree of fields**. You start at a field of the `Query` type and go deeper.

```graphql
query {            # "query" is the operation type (you may leave it out for queries)
  posts {          # a field on Query that returns [Post!]!
    title          # a scalar field = a leaf, no { } after it
    author {       # an object field: you MUST say which of its fields you want
      name
    }
  }
}
```

Rules to remember:

1. **Scalar fields** (`String`, `Int` ...) have no `{ }`.
2. **Object fields** (`author: User!`) need a *selection set* `{ ... }`. If you forget it, you get an error like *Field "author" of type "User!" must have a selection of subfields*.
3. The **response has the same shape** as your query. Lists in the schema become JSON arrays.
4. You can go as deep as the schema allows: `posts -> comments -> author -> posts -> ...`

One request can replace many REST calls: posts + their authors + their comments, together.

### interview
A query is a tree of fields that starts at the Query type. Scalar fields are leaves, and object fields need a selection set where I name the sub-fields I want. The response has exactly the same shape as the query, so the client knows what it gets. This lets me load related data, like posts with authors and comments, in one round trip.

### task
For **every post**, get:

- its `title`
- the `name` of its `author`
- the `text` of each of its `comments`

### hints
1. `author { name }` and `comments { text }` go inside `posts { ... }`, next to `title`.

## step arguments
title: Arguments
kind: code
lang: graphql
check: lib
minutes: 5

### concept
Fields can take **arguments**, like function parameters. The schema says which arguments exist and their types:

```graphql
type Query {
  user(id: ID!): User                               # id is required (!)
  posts(status: PostStatus, limit: Int): [Post!]!   # both optional
}
```

You pass them in round brackets:

```graphql
query {
  user(id: "2") { name }
  posts(limit: 3) { title }
}
```

- Strings and IDs use double quotes: `"2"`. Numbers and booleans do not: `3`, `true`.
- Argument order does not matter.
- A required argument (`ID!`) that is missing is a **validation error**: the query is rejected before it runs.
- **Any** field can have arguments, not only top-level ones. For example `posts(limit: 5)` inside a `user` is fine if the schema defines it.

In REST you put these in the URL (`/users/2`, `?limit=3`). In GraphQL every field has its own arguments.

### interview
Arguments are like function parameters on a field, and they are typed by the schema, so a required argument is marked with an exclamation mark. Any field, at any depth, can take arguments, unlike REST where parameters belong to the whole URL. Wrong or missing arguments are caught by validation before execution.

### task
In **one query**, get:

1. the `name` of the user with id `"3"`
2. the `title` of only the **first 2 posts** (use the `limit` argument of `posts`)

### hints
1. `user(id: "3") { name }` and `posts(limit: 2) { title }`, both directly inside `query { }`.

## step variables
title: Variables (and why not string concatenation)
kind: code
lang: graphql
check: lib
minutes: 5

### concept
Real apps do not write values inside the query text. They use **variables**:

```graphql
query GetUser($id: ID!) {      # 1. declare: $name and its type
  user(id: $id) {              # 2. use it
    name
  }
}
```

```json
{ "id": "2" }                   // 3. send the values as separate JSON
```

The HTTP body then looks like this:

```json
{
  "query": "query GetUser($id: ID!) { user(id: $id) { name } }",
  "variables": { "id": "2" }
}
```

**Why not build the query with string concatenation** (`` `user(id: "${id}")` ``)?

1. **Safety**: a value with a quote or `}` inside can break or change your query (like SQL injection).
2. **Types are checked**: the server checks that `$id` really is an `ID!`. A wrong type is rejected.
3. **The query text never changes**, so it can be parsed and validated once, cached, and used as a *persisted query* (the client sends only a hash).
4. Tools (Apollo Client, codegen) need a static query text.

Extra syntax:

- Default value: `query Posts($limit: Int = 10)`
- Variable types must be **input** types: scalars, enums, input objects (not object types like `User`).
- A required variable (`ID!`) that is missing -> the request fails before running.

In this lesson there is a **Variables** box under the editor. Run sends its JSON as `variables`.

### interview
Variables let me keep the query text static and send the values separately as JSON. The server type-checks each variable against its declared type, which also prevents injection problems from string building. Because the query text does not change, it can be cached, persisted or hashed, and tools like Apollo Client and codegen depend on that.

### task
The query has the id `"1"` hard-coded. Change it to use a variable:

1. declare `$id` of type `ID!` on the operation `GetUser`
2. use `$id` in `user(id: ...)`

Keep the fields `name` and `email`. The checker runs your query with **different** ids, so a hard-coded value will fail.

### hints
1. `query GetUser($id: ID!) { user(id: $id) { name email } }`. The Variables box already contains `{ "id": "2" }`.

## step operation-names
title: Operation types and operation names
kind: code
lang: graphql
check: lib
minutes: 5

### concept
Every request is an **operation**. There are 3 operation types:

| Type | Purpose |
|---|---|
| `query` | read data |
| `mutation` | change data |
| `subscription` | get live updates (later lesson) |

An operation can have a **name**:

```graphql
query DashboardUsers {     # "DashboardUsers" is the operation name
  users { name }
}
```

Why names matter:

- **Logs and monitoring**: you see `DashboardUsers took 900 ms` instead of `anonymous query`.
- **Debugging** in the browser network tab and server traces.
- **Required** when one document has **more than one operation**. Then the client must send `operationName` in the request to say which one to run:

```json
{ "query": "query A { ... } query B { ... }", "operationName": "B" }
```

- Tools such as Apollo Client and GraphQL Code Generator use the name for caching, generated TypeScript types (`DashboardUsersQuery`) and persisted queries.

Good practice: **always name your operations**, in PascalCase.

In this playground, if a document has several named operations, **Run** executes each one and shows all results.

### interview
There are three operation types: query, mutation and subscription. I always give operations a name because it shows up in logs, tracing and APM tools, and code generators use it for type names. If one document contains several operations, the request must include operationName so the server knows which one to execute.

### task
Make one document with **two named operations**:

1. `UserNames`: the `name` of every user
2. `PostTitles`: the `title` of every post

### hints
1. ```graphql
   query UserNames { users { name } }
   query PostTitles { posts { title } }
   ```

## step aliases
title: Aliases (same field twice)
kind: code
lang: graphql
check: lib
minutes: 5

### concept
In JSON, one object cannot have two keys with the same name. So you cannot ask for the same field twice with different arguments:

```graphql
query {
  user(id: "1") { name }
  user(id: "2") { name }     # ERROR: fields "user" conflict
}
```

An **alias** gives a field a new name **in the response**:

```graphql
query {
  alice: user(id: "1") { name }
  bob: user(id: "2") { name }
}
```

```json
{ "data": { "alice": { "name": "Alice Smith" }, "bob": { "name": "Bob Kumar" } } }
```

Syntax: `aliasName: fieldName(args)`. Aliases work at any depth, and also for renaming a field to the name your UI likes: `likeCount: likes`.

The server does not know about aliases in its resolvers; it only changes the key in the JSON.

### interview
An alias renames a field in the response, written as `alias: field`. It is needed when I fetch the same field twice with different arguments, like two users in one query, because JSON keys must be unique. It also lets me rename fields to match what the UI expects, without any server change.

### task
The starter fails with a validation error (try **Run**). Fix it with aliases:

- user `"1"` as `alice`
- user `"2"` as `bob`

Each with `name` and `email`.

### hints
1. `alice: user(id: "1") { name email }` and `bob: user(id: "2") { name email }`.

## step fragments
title: Fragments
kind: code
lang: graphql
check: lib
minutes: 5

### concept
A **fragment** is a reusable list of fields. Write it once, use it many times:

```graphql
fragment UserCard on User {    # name of the fragment + the type it applies to
  id
  name
  email
}

query {
  users { ...UserCard }                       # "..." spreads the fragment here
  post(id: "1") {
    title
    author { ...UserCard }
  }
}
```

Why use fragments:

- **No copy-paste**: change the fields in one place.
- **Colocation** (a common React pattern): each component declares the data it needs as a fragment, and the page query combines them. Relay and Apollo use this a lot.

**Inline fragments** (`... on Type`) are used when a field can return **different types** (an `interface` or a `union`):

```graphql
query {
  search(text: "graph") {
    __typename                  # tells you which type each item is
    ... on Post { title }
    ... on User { name }
  }
}
```

A fragment does nothing on the server by itself. The server just expands it into the fields.

### interview
A fragment is a named, reusable selection of fields on a specific type, spread with three dots. It avoids repeating field lists and lets each UI component declare its own data needs, which is called colocation. Inline fragments with `... on Type` are how we pick fields from interfaces and unions, together with `__typename`.

### task
The same 3 fields are written twice. Make a fragment named **`UserCard`** on `User` with `id`, `name`, `email`, and use it in **both** places.

### hints
1. Add `fragment UserCard on User { id name email }` at the bottom, then replace each field list with `...UserCard`.
