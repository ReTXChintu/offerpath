---
id: performance
title: Performance
order: 5
minutes: 10
interviewWeight: 3
topics: [graphql]
---

## step n-plus-one
title: The N+1 problem
kind: code
lang: javascript
check: lib
minutes: 5

### concept
Look at this query and these simple resolvers:

```graphql
{ posts { title author { name } } }
```

```js
Query: { posts: (_, __, { db }) => db.posts.all() },                     // 1 query
Post:  { author: (post, _, { db }) => db.users.findById(post.authorId) }, // runs once PER post
```

Database calls:

```sql
SELECT * FROM posts                -- 1
SELECT * FROM users WHERE id = '2' -- for post 1
SELECT * FROM users WHERE id = '1' -- for post 2
SELECT * FROM users WHERE id = '3' -- for post 3
SELECT * FROM users WHERE id = '1' -- for post 4 (again user 1!)
SELECT * FROM users WHERE id = '2' -- for post 5 (again user 2!)
```

**1 query for the list + N queries for the N items = N+1.** With 100 posts that is 101 queries. If you also load `comments { author { name } }`, it grows even more.

**Why does GraphQL cause this?** Each resolver is independent. `Post.author` runs once per post and does not know that 4 other `Post.author` resolvers are running at the same time and need the same table.

**Fixes:**

1. **DataLoader** (the standard answer): collect all ids, load them in **one** `WHERE id IN (...)` query (next lesson).
2. Join in the parent resolver (load posts with authors in one SQL join). Works, but you load authors even when the client did not ask for them (you can check `info` to decide; tools like `graphql-parse-resolve-info` help).
3. Caching (Redis) helps, but does not fix the pattern.

In this playground every DB call is counted and shown as **DB calls** in the output.

### interview
The N+1 problem happens because each field resolver runs independently: one query loads N parent items, and then a child resolver like Post.author runs once per item and makes N more queries. The standard fix is DataLoader, which batches all the keys requested in the same tick into one query and caches them per request. Joins with look-ahead on the info argument are another option.

### task
1. Write the simple (slow) resolver `Post.author` with `db.users.findById(post.authorId)`.
2. Press **Run** and look at **DB calls** for the query `posts { title author { name } }`.
3. Set `tripsForAuthors` to the number of DB calls you saw.

(Next lesson you will fix it.)

### hints
1. There are 5 posts: 1 call for the list + 1 call per post. The resolver is `author: (post, _, { db }) => db.users.findById(post.authorId)`.

## step dataloader
title: DataLoader: batching and per-request caching
kind: code
lang: javascript
check: lib
minutes: 5

### concept
**DataLoader** (a small library from Facebook) fixes N+1 with two tricks:

1. **Batching**: you call `loader.load(id)` many times. DataLoader waits until the current tick of the event loop ends, collects **all** the ids, and calls your **batch function once** with the list.
2. **Caching**: if the same id is asked again in the same request, it returns the cached promise. User 1 is loaded once even if 10 posts have author 1.

```js
import DataLoader from 'dataloader';

const userById = new DataLoader(async (ids) => {           // ids = ['2', '1', '3']
  const rows = await db.users.findByIds(ids);              // ONE query: WHERE id IN (...)
  return ids.map((id) => rows.find((u) => u.id === id) ?? null);  // SAME ORDER as ids!
});

// in the resolver:
author: (post, _, { loaders }) => loaders.userById.load(post.authorId),
```

**The batch function rules** (interview favourite):

- It gets an array of keys and must return a Promise of an array of **the same length**,
- in **the same order** as the keys (SQL `IN` returns rows in any order, so map them back!),
- with `null` (or an `Error`) for keys that were not found.

**Create a NEW DataLoader for every request** (in the context function), never one global loader:

- The cache would keep **stale data** forever (after a mutation you still get the old user).
- It could **leak data between users** (a user who may not see a record gets it from another user's cache).
- Memory would grow forever.

```js
function createContext({ db }) {
  return { loaders: { userById: new DataLoader((ids) => batchUsers(db, ids)) } };
}
```

Result: `posts { author { name } }` goes from 1+N queries to **2** queries.

### interview
DataLoader batches all load calls made in the same event-loop tick into one call of a batch function, so N lookups become one WHERE id IN query, and it caches results by key for the request. The batch function must return results in the same order and same length as the keys, with null or an error for missing ones. I create new loaders per request in the context, because a global loader would serve stale data and could leak data between users.

### task
1. In `createContext`, return `{ loaders: { userById: new DataLoader(...) } }`. The batch function uses **`db.users.findByIds(ids)`** (one DB call; rows come back in table order, so map them back to the order of `ids`).
2. Change `Post.author` to use `context.loaders.userById.load(post.authorId)`.

The checker wants **at most 2 DB calls** for `posts { title author { name } }`, correct authors, and a **new loader per request**.

### hints
1. ```js
   function createContext({ db }) {
     return {
       loaders: {
         userById: new DataLoader(async (ids) => {
           const rows = db.users.findByIds(ids);
           return ids.map((id) => rows.find((u) => u.id === id) ?? null);
         }),
       },
     };
   }
   ```
