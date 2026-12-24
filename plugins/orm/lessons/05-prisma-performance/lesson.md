---
id: prisma-performance
title: Prisma: Performance
order: 5
minutes: 6
interviewWeight: 3
topics: [orm, prisma]
---

## step prisma-n-plus-1
title: The N+1 problem (count the queries!)
kind: code
lang: javascript
check: lib
minutes: 6

### concept
**N+1** = you run **1** query to get a list, then **1 more query for each item** (N items → N more queries).

```js
const posts = await prisma.post.findMany();               // 1 query
for (const p of posts) {
  p.author = await prisma.user.findUnique({ where: { id: p.authorId } }); // + N queries
}
```

With 8 posts that is 9 queries. With 1,000 posts, 1,001 round trips to the database. Each round trip costs network time, so the page gets slow, and it gets worse as data grows. It is easy to miss: the code looks clean.

## Fixes

1. **include / select the relation** — Prisma loads all authors with **one** extra query: `SELECT ... FROM User WHERE id IN (1,2,3,4)`. Total: **2** queries for any N.
2. **Manual batching** — collect the ids, one `findMany({ where: { id: { in: ids } } })`, join in JS with a `Map`.
3. **JOIN** — `relationLoadStrategy: 'join'` (Prisma preview) or `$queryRaw`: **1** query.
4. In **GraphQL** resolvers: use a **DataLoader**. Prisma's `findUnique` is batched automatically when the calls happen in the same tick.

How to **find** N+1: turn on query logging (`log: ['query']`), use APM tools, or look for `await` inside a loop.

### interview
N+1 is when I load a list with one query and then run one more query per item, for example the author of each post. It looks fine in code but means hundreds of round trips. In Prisma I fix it with include or select on the relation, which loads all related rows with one WHERE id IN query, or I batch the ids myself with findMany and in. In GraphQL I use DataLoader. I find it by logging queries.

### task
The starter returns the **right data**, but it sends **9** SQL queries. Run it and look at the SQL panel.

Rewrite it so it returns the **same result** with **at most 2** queries.
Result: `[{ title, author }]` for all 8 posts, ordered by `id`, where `author` is the author's **name**.


Your code is the body of an async function on a fresh copy of the sample database. It can use: `prisma, Prisma`. `return` the value the task asks for.

### hints
1. One call: `findMany({ orderBy: { id: 'asc' }, select: { title: true, author: { select: { name: true } } } })`, then map `p.author.name`.
