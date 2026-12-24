---
id: final-interview-round
title: Final interview round
order: 12
minutes: 72
interviewWeight: 3
topics: [orm, prisma, drizzle, typeorm, mongoose, mongodb, sequelize]
project: true
---

## step final-1-prisma-top-tags
title: 1 · Prisma: the two most used tags
kind: code
lang: javascript
check: lib
minutes: 12

### concept
**Interviewer:** "Show me the two tags used on the most posts, with the number of posts. One query for the tags, please — no loops."

Remember: you can **order by a relation count**: `orderBy: { posts: { _count: 'desc' } }`.

### task
Return `[{ name, posts }]` for the **top 2** tags by number of posts, highest first.

Your code is the body of an async function on a fresh copy of the sample database. It can use: `prisma, Prisma`. `return` the value the task asks for.

### hints
1. `orderBy: { posts: { _count: 'desc' } }` and `select: { name: true, _count: { select: { posts: true } } }`.

## step final-2-prisma-cascade
title: 2 · Prisma: delete a user — what happens to the posts?
kind: code
lang: javascript
check: lib
minutes: 12

### concept
**Interviewer:** "A user deletes their account. What happens to their profile, posts and comments? Show me."

Our schema has `onDelete: Cascade` on every relation to `User` and `Post`. So the **database** deletes the children for you.

| `onDelete` | What happens to the children |
|---|---|
| `Cascade` | deleted too |
| `Restrict` / `NoAction` | the delete **fails** (P2003) while children exist |
| `SetNull` | FK set to null (the FK must be optional) |
| `SetDefault` | FK set to its default |

Without a cascade, you must delete the children first, **in a transaction**. Many real apps use **soft delete** (`deletedAt`) instead, to keep history.

### task
Delete **Ravi** (`ravi@example.com`) with **one** `delete` call. Then return the counts `{ profiles, posts, comments }` that are left.

(Ravi has 1 profile, 2 posts, wrote 2 comments, and his posts have 2 comments from others.)


Your code is the body of an async function on a fresh copy of the sample database. It can use: `prisma, Prisma`. `return` the value the task asks for.

### hints
1. `await prisma.user.delete({ where: { email: 'ravi@example.com' } })` — email is unique, so it works in `delete`.

## step final-3-drizzle-groupby
title: 3 · Drizzle: GROUP BY with HAVING
kind: code
lang: javascript
check: lib
minutes: 12

### concept
**Interviewer:** "In Drizzle, give me every city with **at least 2 users**, with the number of users and their total balance."

```js
db.select({ city: users.city, users: count(), balance: sum(users.balance).mapWith(Number) })
  .from(users)
  .groupBy(users.city)
  .having(({ users }) => gte(users, 2))  // or: .having(gte(count(), 2))
```

Note: `sum()` returns a **string** by default (big numbers can overflow JS numbers). `.mapWith(Number)` converts it.

### task
Return `[{ city, users, balance }]` for cities with at least 2 users, ordered by city. Numbers must be numbers.

Your code is the body of an async function on a fresh copy of the sample database. It can use: `db, users, profiles, posts, tags, postTags, comments, eq, ne, and, or, not, gt, gte, lt, lte, like, inArray, isNull, isNotNull, desc, asc, count, sum, avg, sql`. `return` the value the task asks for.

### hints
1. Chain `.groupBy(users.city).having(gte(count(), 2)).orderBy(asc(users.city))` and use `sum(users.balance).mapWith(Number)`.

## step final-4-typeorm-no-comments
title: 4 · TypeORM: posts with no comments (LEFT JOIN … IS NULL)
kind: code
lang: javascript
check: lib
minutes: 12

### concept
**Interviewer:** "Find all posts that have **no comments**, in one query, with TypeORM."

The classic SQL trick is an **anti-join**: `LEFT JOIN` the comments, keep the rows where the comment is `NULL`.

```sql
SELECT p.id, p.title FROM posts p
LEFT JOIN comments c ON c.post_id = p.id
WHERE c.id IS NULL
```

In TypeORM's QueryBuilder: `.leftJoin('p.comments', 'c').where('c.id IS NULL')`. (`leftJoin` joins without selecting; `leftJoinAndSelect` also loads the comments.)

### task
Return the **titles** of posts with no comments, ordered by `id`, using **one** SQL query.

Your code is the body of an async function on a fresh copy of the sample database. It can use: `dataSource, User, Profile, Post, Tag, Comment, In, Like, MoreThan, MoreThanOrEqual, LessThan, Not, IsNull, Between`. `return` the value the task asks for.

### hints
1. `dataSource.getRepository(Post).createQueryBuilder('p').leftJoin('p.comments', 'c').where('c.id IS NULL').orderBy('p.id', 'ASC').getMany()`

## step final-5-mongoose-lookup
title: 5 · Mongoose: comment counts with $lookup
kind: code
lang: javascript
check: lib
minutes: 12

### concept
**Interviewer:** "For every post tagged **sql**, show the title and how many comments it has. One round trip to MongoDB."

```js
Post.aggregate([
  { $match: { tags: 'sql' } },                  // matches if the array contains 'sql'
  { $lookup: { from: 'comments', localField: '_id', foreignField: 'post', as: 'comments' } },
  { $project: { _id: 0, title: 1, comments: { $size: '$comments' } } },
  { $sort: { comments: -1, title: 1 } },
]);
```

`from` is the **collection name** (`comments`), not the model name. `$lookup` is a left outer join, done inside the database — unlike `populate()`, which sends another query from Node.

### task
Return `[{ title, comments }]` for posts tagged `sql`, most comments first, then by title (A→Z). Use **one** aggregate.

Your code is the body of an async function on a fresh copy of the sample database. It can use: `mongoose, User, Post, Comment`. `return` the value the task asks for.

### hints
1. `{ $lookup: { from: 'comments', localField: '_id', foreignField: 'post', as: 'comments' } }`, then `{ $project: { _id: 0, title: 1, comments: { $size: '$comments' } } }` and `{ $sort: { comments: -1, title: 1 } }`.

## step final-6-sequelize-transaction
title: 6 · Sequelize: create a post with tags, all or nothing
kind: code
lang: javascript
check: lib
minutes: 12

### concept
**Interviewer:** "Create a post and attach tags by name. If **any** tag does not exist, nothing must be saved."

A **managed** transaction in Sequelize commits when the callback returns and rolls back when it throws:

```js
await sequelize.transaction(async (t) => {
  const post = await Post.create({ ... }, { transaction: t });   // pass t to EVERY query
  const tags = await Tag.findAll({ where: { name: names }, transaction: t });
  await post.addTags(tags, { transaction: t });                   // belongsToMany helper
});
```

The classic bug: forgetting `{ transaction: t }` on one query. That query then runs **outside** the transaction and is not rolled back. (Sequelize can pass `t` automatically with CLS: `Sequelize.useCLS(namespace)`.)

### task
Finish `createPost(title, tagNames)`: create a published post for author **1**, find the tags, and if one is missing throw `new Error('Unknown tag')`. Use a **transaction**.

The starter calls it twice: `['prisma', 'sql']` (ok) and `['prisma', 'nope']` (must fail and leave **no** post behind). Return value: `['ok', 'failed: Unknown tag']`.


Your code is the body of an async function on a fresh copy of the sample database. It can use: `sequelize, models, Op, DataTypes, User, Profile, Post, Tag, PostTag, Comment`. `return` the value the task asks for.

### hints
1. `await sequelize.transaction(async (t) => { ... })` and add `{ transaction: t }` to `create`, `findAll` (inside its options) and `addTags`.
