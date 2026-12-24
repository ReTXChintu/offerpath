---
id: the-bigger-picture
title: The bigger picture
order: 7
minutes: 12
interviewWeight: 2
topics: [graphql]
---

## step subscriptions
title: Subscriptions (real-time updates)
kind: read
minutes: 3

### concept
A **subscription** is the third operation type. The client says "tell me whenever X happens", and the server **pushes** results over a long-lived connection.

```graphql
type Subscription {
  commentAdded(postId: ID!): Comment!
}
```

```graphql
subscription OnComment {
  commentAdded(postId: "1") {
    text
    author { name }
  }
}
```

Every time someone adds a comment to post 1, the client receives a normal GraphQL result `{ "data": { "commentAdded": { ... } } }`.

**Transport:** not normal HTTP request/response. Usually:

- **WebSocket** with the `graphql-ws` protocol (most common), or
- **Server-Sent Events (SSE)** (GraphQL Yoga supports it out of the box; simpler, works over HTTP).

**Server side (with a PubSub):** the mutation publishes an event; the subscription resolver returns an **async iterator**.

```js
import { createPubSub } from 'graphql-yoga';
const pubsub = createPubSub();

const resolvers = {
  Mutation: {
    addComment: async (_, { input }, { db }) => {
      const comment = await db.comments.insert(input);
      pubsub.publish(`comment:${input.postId}`, comment);   // 1. publish
      return comment;
    },
  },
  Subscription: {
    commentAdded: {
      subscribe: (_, { postId }) => pubsub.subscribe(`comment:${postId}`), // 2. async iterator
      resolve: (comment) => comment,                                        // 3. shape each event
    },
  },
};
```

NestJS: `@Subscription(() => Comment)` returning `pubSub.asyncIterableIterator('commentAdded')`.

**Things to say about production:**

- An in-memory PubSub works only on **one** server instance. With several instances, use **Redis** PubSub (or Kafka, NATS) so every instance gets the events.
- Authenticate on **connect** (WebSocket `connectionParams`), because there are no headers per message.
- Each open connection uses memory. Plan for scaling, and consider SSE or simple polling for low-frequency updates.
- **Alternatives:** polling (`pollInterval` in Apollo Client), or **live queries**.

This playground does not run a subscription demo, but the code above is the complete pattern.

### interview
Subscriptions are the third operation type and push results to the client over a long-lived connection, usually WebSocket with the graphql-ws protocol or Server-Sent Events. On the server, a mutation publishes an event to a PubSub and the subscription resolver returns an async iterator for that topic. In production I use a Redis-backed PubSub so all instances receive events, authenticate in the connection params, and use polling instead when updates are rare.

## step schema-first-vs-code-first
title: Schema-first vs code-first (NestJS)
kind: read
minutes: 3

### concept
There are two ways to build the schema:

**Schema-first (SDL-first):** you write the SDL by hand, then write resolvers that match it. This is what you did in this playground.

```js
const typeDefs = `type Post { id: ID! title: String! }  type Query { posts: [Post!]! }`;
const resolvers = { Query: { posts: () => db.posts.all() } };
```

**Code-first:** you write classes/code with types, and the library **generates** the SDL.

NestJS with `@nestjs/graphql` (code-first):

```ts
// post.model.ts
import { ObjectType, Field, ID, Int, registerEnumType } from '@nestjs/graphql';

export enum PostStatus { DRAFT = 'DRAFT', PUBLISHED = 'PUBLISHED' }
registerEnumType(PostStatus, { name: 'PostStatus' });

@ObjectType()
export class Post {
  @Field(() => ID) id: string;
  @Field() title: string;                          // String!
  @Field(() => Int) likes: number;                 // Int!
  @Field({ nullable: true }) rating?: number;      // Float (nullable)
  @Field(() => PostStatus) status: PostStatus;
}

// create-post.input.ts
@InputType()
export class CreatePostInput {
  @Field() title: string;
  @Field(() => ID) authorId: string;
}

// posts.resolver.ts
@Resolver(() => Post)
export class PostsResolver {
  constructor(private posts: PostsService, private users: UsersService) {}

  @Query(() => [Post])
  posts(@Args('status', { type: () => PostStatus, nullable: true }) status?: PostStatus) {
    return this.posts.findAll(status);
  }

  @Mutation(() => Post)
  @UseGuards(GqlAuthGuard)
  createPost(@Args('input') input: CreatePostInput, @Context() ctx) {
    return this.posts.create(input, ctx.req.user);
  }

  @ResolveField(() => User)              // the "Post.author" field resolver
  author(@Parent() post: Post, @Context('loaders') loaders) {
    return loaders.userById.load(post.authorId);
  }
}

// app.module.ts
GraphQLModule.forRoot<ApolloDriverConfig>({
  driver: ApolloDriver,
  autoSchemaFile: 'schema.gql',          // code-first: Nest writes the SDL here
  context: ({ req }) => ({ req, loaders: createLoaders() }),
});
```

Mapping to what you learned: `@Query`/`@Mutation` = root fields, `@ResolveField` + `@Parent()` = the resolver chain, `@Args` = args, `@Context` = context, `@InputType` = input. NestJS also supports schema-first (`typePaths: ['./**/*.graphql']`).

| | Schema-first | Code-first |
|---|---|---|
| Source of truth | the `.graphql` SDL files | the TypeScript classes |
| Pros | Easy to read and review; design the API first with frontend; language-neutral | One source of truth, TypeScript types and schema never drift; refactoring is easy |
| Cons | SDL and resolver types can drift (fix with codegen) | Schema is harder to see; decorators are verbose |
| Tools | Apollo Server, Yoga, GraphQL Code Generator | NestJS, TypeGraphQL, Pothos, Nexus |

### interview
Schema-first means I write SDL and then resolvers that implement it, which is great for API design discussions, but I need codegen to keep TypeScript types in sync. Code-first means the schema is generated from code, for example NestJS decorators like ObjectType, Field, Resolver, Query and ResolveField, so types and schema cannot drift. In NestJS I would use code-first with autoSchemaFile, guards for auth and DataLoaders created per request in the context.

## step apollo-client-cache
title: Apollo Client caching (normalized cache)
kind: read
minutes: 3

### concept
On the frontend, **Apollo Client** sends queries and keeps results in a **normalized cache** (`InMemoryCache`).

**Normalized** means: every object is stored **once**, by a key made of `__typename` + `id`:

```text
Query result                            Cache (flat table)
{ posts: [                              ROOT_QUERY.posts -> [ref Post:1, ref Post:2]
   { __typename: "Post", id: "1",       Post:1 -> { title: "...", author: ref User:2 }
     title: "...",                      Post:2 -> { title: "...", author: ref User:1 }
     author: { __typename: "User",      User:2 -> { name: "Bob Kumar" }
               id: "2", name: "Bob" } } User:1 -> { name: "Alice Smith" }
]}
```

Why it matters:

1. **Automatic updates.** A mutation returns `{ __typename: "User", id: "2", name: "Bobby" }`. Apollo updates `User:2` in the cache, and **every** component that shows user 2 re-renders. No extra code. This is why mutations should return the changed object with its `id`.
2. **No duplicate data.** User 2 appears in 10 queries but is stored once.
3. Apollo adds `__typename` to your queries automatically.
4. **Always ask for `id`** in queries, or the object cannot be normalized.

**Fetch policies** (how `useQuery` uses the cache):

| Policy | Meaning |
|---|---|
| `cache-first` (default) | use the cache if it has all fields, else go to the network |
| `cache-and-network` | show cached data now, also fetch fresh data and update |
| `network-only` | always fetch, but store the result in the cache |
| `no-cache` | always fetch, do not store |
| `cache-only` | never fetch |

**When the cache does not update by itself:** creating or deleting items in a list. The cache does not know a new post belongs in `ROOT_QUERY.posts`. Fix with `refetchQueries`, `cache.modify` / `update` function in `useMutation`, or `cache.evict`.

```tsx
const { data, loading, error } = useQuery(GET_POSTS, { variables: { status: 'PUBLISHED' } });
const [likePost] = useMutation(LIKE_POST);   // returns { id likes } -> cache updates itself
const [createPost] = useMutation(CREATE_POST, { refetchQueries: ['GetPosts'] });
```

Custom keys: `new InMemoryCache({ typePolicies: { Product: { keyFields: ['sku'] } } })`. Pagination: `typePolicies` with `merge` functions or `relayStylePagination()`.

Errors: `errorPolicy: 'none'` (default: any error -> `error`, data dropped), `'all'` (you get both data and errors, good for partial results), `'ignore'`.

### interview
Apollo Client uses a normalized in-memory cache where each object is stored once under a key of __typename plus id. When a mutation returns an updated object with its id, every query showing it updates automatically, which is why I always select id. For list additions or deletions the cache cannot know what changed, so I use refetchQueries or a cache update function, and I pick fetch policies like cache-first or cache-and-network per screen.

## step federation
title: Federation (one graph, many services)
kind: read
minutes: 3

### concept
In a big company, one GraphQL server for everything becomes a bottleneck. **Federation** lets each team own a **subgraph** (a normal GraphQL service), and a **router/gateway** combines them into **one supergraph**. The client still sees one endpoint and one schema.

```text
           client
             |
        [ Router ]   (Apollo Router, Hive Gateway, Cosmo ...)
        /        \
 [Users subgraph] [Posts subgraph]
```

The magic is that one **entity** can get fields from several subgraphs:

```graphql
# users subgraph
type User @key(fields: "id") {      # @key = how to identify a User across services
  id: ID!
  name: String!
}

# posts subgraph
type Post @key(fields: "id") {
  id: ID!
  title: String!
  author: User!
}

type User @key(fields: "id") {      # extends the same entity
  id: ID!
  posts: [Post!]!                   # the posts service adds this field to User
}
```

The posts subgraph also implements a **reference resolver** (`__resolveReference({ id })`), so the router can ask it "give me the `posts` for User 2".

For `{ user(id: "2") { name posts { title } } }` the router builds a **query plan**: ask users-service for `name`, then ask posts-service for `posts` of `User:2`, then merge.

**Federation vs schema stitching:** stitching (older) merges schemas in the gateway with custom code; federation puts the joining rules (`@key`) in the subgraphs, so teams work independently.

**When to use:** many teams and services. For one team, one server (a modular monolith) is simpler.

### interview
Federation splits one GraphQL API into subgraphs owned by different teams, and a router composes them into a single supergraph, so clients still use one endpoint. Entities are marked with @key, and several subgraphs can contribute fields to the same entity, resolved through reference resolvers. The router builds a query plan across services. It fits organisations with many teams; for a single team one server is simpler.
