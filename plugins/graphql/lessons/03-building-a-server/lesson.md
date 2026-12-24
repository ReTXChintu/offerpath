---
id: building-a-server
title: Building a server
order: 3
minutes: 20
interviewWeight: 3
topics: [graphql]
---

## step resolvers
title: Writing resolvers: the 4 arguments
kind: code
lang: javascript
check: lib
minutes: 5

### concept
Now you are the **server**. A GraphQL server = **schema** (SDL) + **resolvers**.

A **resolver** is a function that returns the value of **one field**. The resolver map has the same shape as the schema:

```js
const typeDefs = `
  type Query {
    user(id: ID!): User
  }
`;

const resolvers = {
  Query: {
    user: (parent, args, context, info) => {
      return context.db.users.findById(args.id);
    },
  },
};
```

**The 4 arguments** (learn these by heart):

| # | Name | What it is |
|---|---|---|
| 1 | `parent` | The value returned by the **parent field's** resolver. For top-level `Query` fields it is the *root value* (usually `undefined`). Some people call it `root` or `obj`. |
| 2 | `args` | The **arguments** of this field: `{ id: "2" }`. Variables are already filled in. |
| 3 | `context` | One object **shared by all resolvers in one request**: database, current user, loaders. |
| 4 | `info` | Details about the query: field name, path, return type, the AST. Rarely used (advanced: look-ahead, caching hints). |

A resolver can return:

- a plain value (`"hello"`, an object, an array),
- a **Promise** (async function), GraphQL waits for it,
- `null` (only OK if the field is nullable),
- or it can **throw** an error (Errors lessons).

You do not have to use all arguments. Use `_` for the ones you skip: `(_, { id }, { db }) => ...`

**How this playground runs your code:** your code declares `typeDefs` (a string) and `resolvers` (an object). The playground builds a real GraphQL Yoga server from them, exactly like `createSchema({ typeDefs, resolvers })`. A fake database is in `context.db` (also as `db`). Open **Database helpers** below the editor to see its functions. `console.log` output is shown under the results.

### interview
A resolver is a function that produces the value for one field, and the resolver map mirrors the schema types. Every resolver gets four arguments: parent, which is the result of the parent field; args, the field arguments; context, an object shared by all resolvers of one request, like the DB connection and current user; and info, which holds the AST and path of the query. Resolvers can return values or promises, and GraphQL waits for them.

### task
The schema is ready. Write the 3 resolvers:

1. `Query.hello(name)`: returns `"Hello, <name>!"`, or `"Hello, world!"` if no name is given.
2. `Query.users`: all users, from `context.db.users.all()`.
3. `Query.user(id)`: one user, from `context.db.users.findById(id)` (returns `null` if not found, which is fine because `User` is nullable).

### hints
1. ```js
   hello: (_, args) => `Hello, ${args.name ?? 'world'}!`,
   users: (_, __, context) => context.db.users.all(),
   user: (_, args, context) => context.db.users.findById(args.id),
   ```

## step resolver-chain
title: The resolver chain and default resolvers
kind: code
lang: javascript
check: lib
minutes: 5

### concept
How does GraphQL run this query?

```graphql
{ posts { title author { name } } }
```

It walks the tree **from the top**:

```text
Query.posts(parent = root)            -> returns 5 post rows from the DB
  for each post row:
    Post.title(parent = post row)     -> "GraphQL in 5 minutes"
    Post.author(parent = post row)    -> returns a user row
      User.name(parent = user row)    -> "Bob Kumar"
```

The **return value of one resolver becomes the `parent` of the resolvers one level deeper**. This is the *resolver chain*.

**Default resolvers.** You did not write `Post.title`. Why does it work? If a field has no resolver, GraphQL uses the **default resolver**: it returns `parent[fieldName]` (and if that is a function, it calls it). The DB row has a `title` property, so `title` just works.

So you only write resolvers for fields that are **different** from the parent object:

| Situation | Example | Resolver |
|---|---|---|
| Same name as the DB column | `title` | none needed |
| Different name | column `created_at`, field `joinedAt` | `joinedAt: (user) => user.created_at` |
| Computed value | `fullName` from first + last name | `(u) => u.first + ' ' + u.last` |
| A relation | `author` from `authorId` | `(post, _, { db }) => db.users.findById(post.authorId)` |

If you forget a resolver for a renamed column, the default resolver returns `undefined` -> `null`. For a non-null field (`String!`) you get the error *Cannot return null for non-nullable field User.joinedAt*. Run the starter to see it.

### interview
GraphQL resolves the query top-down, and each resolver's return value is passed as the parent argument to the resolvers of the child fields. If a field has no resolver, the default resolver returns the property with the same name from the parent object. So I only write resolvers for relations, computed fields or renamed columns.

### task
The DB rows look like this:

- user row: `{ id, name, email, role, created_at }`
- post row: `{ id, title, body, status, likes, authorId, created_at }`

Write 3 resolvers:

1. `User.joinedAt`: the user's `created_at`
2. `User.posts`: posts where `authorId` is this user's id (`db.posts.where('authorId', ...)`)
3. `Post.author`: the user whose id is the post's `authorId`

### hints
1. Use the first argument, `parent`:
   ```js
   User: {
     joinedAt: (user) => user.created_at,
     posts: (user, _, { db }) => db.posts.where('authorId', user.id),
   },
   Post: {
     author: (post, _, { db }) => db.users.findById(post.authorId),
   },
   ```

## step context
title: Context: the current user, the DB, loaders
kind: code
lang: javascript
check: lib
minutes: 5

### concept
The **context** is the 3rd resolver argument. It is **one object per request**, created **before** any resolver runs, and shared by all resolvers of that request.

Typical things in context:

- `db` / repositories / services
- `currentUser` (from the token in the `Authorization` header)
- DataLoaders (later lesson), request id for logging

You create it with a function that receives the HTTP request:

```js
// GraphQL Yoga
createYoga({ schema, context: async ({ request }) => ({ currentUser: await userFrom(request) }) });

// Apollo Server
startStandaloneServer(server, { context: async ({ req }) => ({ currentUser: await userFrom(req) }) });

// NestJS
GraphQLModule.forRoot({ context: ({ req }) => ({ req }) });
```

**Why not a global variable?** Many requests run at the same time in one Node.js process. A global `currentUser` would leak one user's identity into another user's request. The context is per request, so it is safe.

**In this playground:** declare `createContext({ request, db })`. It runs once per request. Whatever you return is merged with `{ db }` and becomes `context`. Read a header with `request.headers.get('authorization')`.

The sessions table has rows like `{ token: 'token-bob', userId: '2' }`.

### interview
The context is an object created once per request, before execution, and passed to every resolver as the third argument. I put request-scoped things there: the authenticated user from the token, database access and DataLoaders. It must be per request and never global, because Node handles many requests concurrently and global state would leak data between users.

### task
1. In `createContext`, read the header `authorization: Bearer <token>`. Find the session with that token (`db.sessions.where('token', token)[0]`). Set `currentUser` to that user (`db.users.findById(session.userId)`), or `null` if there is no header or no session.
2. `Query.me` returns `context.currentUser`.

**Run** sends one request as Bob (`Bearer token-bob`) and one without a header.

### hints
1. ```js
   function createContext({ request, db }) {
     const header = request.headers.get('authorization') ?? '';
     const token = header.replace('Bearer ', '');
     const session = db.sessions.where('token', token)[0];
     return { currentUser: session ? db.users.findById(session.userId) : null };
   }
   ```

## step mutation-resolvers
title: Writing mutations, input types and enums on the server
kind: code
lang: javascript
check: lib
minutes: 5

### concept
On the server, a mutation is just a resolver on the `Mutation` type:

```js
const typeDefs = `
  enum PostStatus { DRAFT PUBLISHED ARCHIVED }

  input CreatePostInput {
    title: String!
    body: String!
    authorId: ID!
  }

  type Mutation {
    createPost(input: CreatePostInput!): Post!
  }
`;

const resolvers = {
  Mutation: {
    createPost: (_, { input }, { db }) => {
      // input = { title, body, authorId }  (already validated against the types)
      return db.posts.insert({ ...input, status: 'DRAFT', likes: 0 });
    },
  },
};
```

Notes:

- GraphQL already checked the **types** of `input` before your resolver runs (for example `title` is a string and not missing). You still check **business rules** (title not empty, author exists).
- An enum value arrives in your resolver as the string `"DRAFT"` (unless you map it).
- Return the **created object**, so the client can read its new `id`.
- Many teams return a *payload type* instead: `type CreatePostPayload { post: Post, errors: [UserError!]! }`. This puts expected business errors in the data. It is a valid design; this playground uses thrown errors (next lessons).

### interview
A mutation is a resolver on the Mutation root type that performs the write and returns the changed or created object. I group arguments in an input type, and GraphQL validates types and required fields before my resolver runs, so in the resolver I only check business rules. Enums give a fixed set of values that arrive in the resolver as strings.

### task
1. In the SDL, change `Post.status` from `String!` to a new enum **`PostStatus`** with `DRAFT`, `PUBLISHED`, `ARCHIVED`.
2. Add an input type **`CreatePostInput`** with `title: String!`, `body: String!`, `authorId: ID!`.
3. Add `type Mutation { createPost(input: CreatePostInput!): Post! }`.
4. Write the resolver: insert with `db.posts.insert({ ...input, status: 'DRAFT', likes: 0 })` and return the new row.

### hints
1. The SDL part:
   ```graphql
   enum PostStatus { DRAFT PUBLISHED ARCHIVED }
   input CreatePostInput { title: String! body: String! authorId: ID! }
   type Mutation { createPost(input: CreatePostInput!): Post! }
   ```
   Resolver: `Mutation: { createPost: (_, { input }, { db }) => db.posts.insert({ ...input, status: 'DRAFT', likes: 0 }) }`
