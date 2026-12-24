---
id: changing-data
title: Changing data
order: 2
minutes: 15
interviewWeight: 2
topics: [graphql]
---

## step mutations
title: Mutations
kind: code
lang: graphql
check: lib
minutes: 5

### concept
A **mutation** is an operation that **changes data** (create, update, delete). It looks just like a query, but starts with `mutation`:

```graphql
mutation LikePost {
  likePost(id: "1") {    # a field on the Mutation type
    id                   # after the change, ask for the new state
    likes
  }
}
```

Important points:

1. **Return the changed object.** The client asks for the updated fields in the same request. Apollo Client then updates its cache automatically (it matches by `id` + `__typename`).
2. **Top-level mutation fields run one after another (in series).** Top-level query fields may run in parallel. So in

```graphql
mutation {
  first: likePost(id: "1") { likes }
  second: likePost(id: "1") { likes }
}
```

   `first` finishes before `second` starts. This is guaranteed by the GraphQL spec.
3. Technically a query resolver *could* change data, but don't do it. Use mutations so clients, caches and tools know what changes data.
4. Name mutations with a verb: `createPost`, `likePost`, `cancelOrder`.

### interview
Mutations are operations that change data, defined on the Mutation root type. They should return the changed object so the client can update its cache in the same round trip. The spec says top-level mutation fields execute serially, in order, while query fields can run in parallel.

### task
Turn the query into a **mutation** that likes post `"1"` **two times** in one request:

- alias `first`: `likePost(id: "1")`, ask for `id` and `likes`
- alias `second`: `likePost(id: "1")`, ask for `id` and `likes`

Look at the result: `first.likes` is 11 and `second.likes` is 12, because they run in order.

### hints
1. ```graphql
   mutation {
     first: likePost(id: "1") { id likes }
     second: likePost(id: "1") { id likes }
   }
   ```

## step input-types
title: Input types
kind: code
lang: graphql
check: lib
minutes: 5

### concept
When a mutation needs many values, put them into one **input type**:

```graphql
input CreatePostInput {          # "input", not "type"
  title: String!
  body: String!
  authorId: ID!
  status: PostStatus = DRAFT     # default value
}

type Mutation {
  createPost(input: CreatePostInput!): Post!
}
```

The client sends the whole object as one variable:

```graphql
mutation CreatePost($input: CreatePostInput!) {
  createPost(input: $input) { id title }
}
```

```json
{ "input": { "title": "Hello", "body": "First post", "authorId": "3" } }
```

**`input` vs `type`:**

| `type` (output) | `input` |
|---|---|
| what the server **returns** | what the client **sends** |
| fields can have arguments and resolvers | only plain fields, no resolvers |
| can use object types | can only use scalars, enums and other inputs |

Why one `input` argument instead of 5 separate arguments? Easier to send as one variable, easy to add optional fields later, and easy to reuse.

**Try this:** change `authorId` in the Variables box to `"99"` and Run. You get **HTTP 200** with `"message": "Author not found"`, `"code": "NOT_FOUND"`, `"path": ["createPost"]` and `"data": null`. That is a normal GraphQL error, not an HTTP error. The Errors lessons explain exactly why.

### interview
Input types are special types used only for arguments, declared with the `input` keyword. Their fields can only be scalars, enums or other input types, and they have no resolvers. The usual pattern is one `input` argument per mutation, passed as a single variable, which makes the API easy to extend with new optional fields.

### task
Change the mutation to use a variable:

1. declare `$input: CreatePostInput!` on `CreatePost`
2. pass it: `createPost(input: $input)`
3. ask for `id`, `title`, `status` and the author's `name`

The checker runs it with different inputs.

### hints
1. `mutation CreatePost($input: CreatePostInput!) { createPost(input: $input) { id title status author { name } } }`

## step enums
title: Enums
kind: code
lang: graphql
check: lib
minutes: 5

### concept
An **enum** is a type with a fixed list of allowed values:

```graphql
enum PostStatus {
  DRAFT
  PUBLISHED
  ARCHIVED
}

type Post { status: PostStatus! }
type Query { posts(status: PostStatus): [Post!]! }
```

How to write enum values:

| Where | How | Example |
|---|---|---|
| inside the query text | **no quotes** | `posts(status: DRAFT)` |
| in JSON variables | a string | `{ "status": "DRAFT" }` |
| in the response | a string | `"status": "DRAFT"` |

`posts(status: "DRAFT")` with quotes is a **validation error**: *Enum "PostStatus" cannot represent non-enum value: "DRAFT"*.

Why enums? The schema documents every allowed value, typos are caught before execution, and tools generate TypeScript union types (`'DRAFT' | 'PUBLISHED' | 'ARCHIVED'`). Convention: values in `UPPER_CASE`.

On the server you can map enum values to other internal values (for example `PUBLISHED` -> `1` in the database) in the resolver map.

### interview
An enum is a type with a fixed set of allowed values, which documents the options and lets validation catch typos. In the query text enum values are written without quotes, while in JSON variables and responses they are strings. Code generators turn them into TypeScript unions, so the client and server stay in sync.

### task
Write a query named `Posts` that takes a variable **`$status: PostStatus!`** and returns `title` and `status` of `posts(status: $status)`.

The checker runs it with `DRAFT` and with `ARCHIVED`.

### hints
1. `query Posts($status: PostStatus!) { posts(status: $status) { title status } }`
