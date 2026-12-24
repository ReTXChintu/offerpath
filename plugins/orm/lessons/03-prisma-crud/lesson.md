---
id: prisma-crud
title: Prisma: CRUD
order: 3
minutes: 18
interviewWeight: 3
topics: [orm, prisma]
---

## step prisma-create
title: create: nested create and connect
kind: code
lang: javascript
check: lib
minutes: 6

### concept
## create

```js
const user = await prisma.user.create({
  data: { email: 'neha@example.com', name: 'Neha', city: 'Bengaluru' },
});
```

`create` returns the new row (with its `id`). `createMany({ data: [...] })` inserts many rows in one query, and returns only `{ count }`.

## Nested writes: create related rows in the same call

```js
await prisma.user.create({
  data: {
    email: 'neha@example.com', name: 'Neha', city: 'Bengaluru',
    profile: { create: { bio: 'Hi!' } },                 // 1-1: create the profile too
    posts: {
      create: [{
        title: 'Hello',
        tags: { connect: [{ name: 'prisma' }] },          // link to an EXISTING tag (by a unique field)
      }],
    },
  },
  include: { profile: true, posts: { include: { tags: true } } }, // what to return
});
```

- `create` – make a new related row.
- `connect` – link to a row that **already exists** (by `id` or any `@unique` field).
- `connectOrCreate` – connect if it exists, else create it.

Prisma runs a nested write **in one transaction**: if one part fails, nothing is saved.

## Errors you should know

- `P2002` – unique constraint failed (email already used).
- `P2025` – record to connect/update/delete was not found.
- `P2003` – foreign key constraint failed.

### interview
With nested writes I can create a user, their profile and posts in one create call, and connect existing tags by a unique field. Prisma runs it in a transaction, so it is all or nothing. connect links an existing row, create makes a new one, and connectOrCreate does either.

### task
In **one** `prisma.user.create` call, create:

- user **Neha** (`neha@example.com`, city `Bengaluru`)
- with a **profile** (bio `'Loves Prisma'`)
- with one **published** post `'Hello Prisma'` that is **connected** to the existing tags `prisma` and `node`.

Return the user **including** `profile` and `posts` (with their `tags`).


Your code is the body of an async function on a fresh copy of the sample database. It can use: `prisma, Prisma`. `return` the value the task asks for.

### hints
1. `profile: { create: { bio: 'Loves Prisma' } }` and `tags: { connect: [{ name: 'prisma' }, { name: 'node' }] }` inside the post. Then `include: { profile: true, posts: { include: { tags: true } } }`.

## step prisma-find
title: findUnique vs findFirst vs findMany
kind: code
lang: javascript
check: lib
minutes: 6

### concept
| Method | Where can be | Returns | Use it for |
|---|---|---|---|
| `findUnique({ where })` | **only** `@id` / `@unique` fields (or a compound unique) | one object or `null` | get by id, by email |
| `findFirst({ where, orderBy })` | **any** filter | the first match or `null` | "the newest post of user 3" |
| `findMany({ where, orderBy, skip, take })` | any filter | an **array** (maybe empty) | lists |
| `findUniqueOrThrow` / `findFirstOrThrow` | same | the object, or **throws** `P2025` | when "not found" is an error |

```js
await prisma.user.findUnique({ where: { email: 'ravi@example.com' } });
await prisma.post.findFirst({ where: { authorId: 1 }, orderBy: { createdAt: 'desc' } });
await prisma.user.findMany({ where: { city: 'Delhi' } });
```

Why have `findUnique` at all? Prisma knows it can return at most one row. It can **batch** many `findUnique` calls made in the same tick into one query (a built-in "dataloader" — great for GraphQL resolvers). `findFirst` adds `LIMIT 1`.

`findUnique({ where: { city: 'Delhi' } })` is a **type error**: `city` is not unique.

### interview
findUnique only accepts unique fields, so it returns one record or null and Prisma can batch it. findFirst accepts any filter and returns the first match, usually with orderBy. findMany returns an array. The OrThrow variants throw P2025 when nothing is found.

### task
Return an object with:

- `ravi`: the **name** of the user with email `ravi@example.com` (use **findUnique**)
- `newestInDelhi`: the **name** of the Delhi user with the **latest** `createdAt` (use **findFirst**)
- `pune`: the **names** of all users in Pune, ordered by id (use **findMany**)
- `missing`: the result of `findUnique` for `nobody@example.com`


Your code is the body of an async function on a fresh copy of the sample database. It can use: `prisma, Prisma`. `return` the value the task asks for.

### hints
1. `(await prisma.user.findUnique({ where: { email: 'ravi@example.com' } })).name`. For "latest" use `orderBy: { createdAt: 'desc' }`. findUnique returns `null` when nothing matches.

## step prisma-update-delete
title: update, upsert, delete, deleteMany
kind: code
lang: javascript
check: lib
minutes: 6

### concept
```js
// update ONE row (where must be unique). Throws P2025 if not found.
await prisma.post.update({ where: { id: 2 }, data: { title: 'New title' } });

// Atomic number operations: no read-then-write race
await prisma.post.update({ where: { id: 2 }, data: { views: { increment: 1 } } });
// also: decrement, multiply, divide, set

// update MANY rows: returns { count }
await prisma.post.updateMany({ where: { published: false }, data: { views: 0 } });

// upsert = update if it exists, else create (where must be unique)
await prisma.tag.upsert({
  where: { name: 'graphql' },
  update: {},                    // nothing to change if it exists
  create: { name: 'graphql' },
});

// delete ONE (returns the deleted row) / deleteMany (returns { count })
await prisma.comment.delete({ where: { id: 7 } });
await prisma.post.deleteMany({ where: { published: false } });
```

Why `{ increment: 1 }` and not `views: post.views + 1`? If two requests read `300` at the same time, both write `301` and one view is lost. `increment` becomes `SET views = views + 1` in **one** SQL statement — the database does it safely.

`deleteMany({})` with an empty `where` deletes **every row**. Be careful.

**Soft delete**: many apps do not really delete. They set `deletedAt` and filter it out (with a Prisma Client extension or a middleware).

### interview
update and delete need a unique where and throw P2025 if the row is missing; updateMany and deleteMany take any filter and return a count. For counters I use atomic increment, which becomes SET views = views + 1, so there is no race condition. upsert is create-or-update on a unique field, which makes the operation idempotent.

### task
Do these four writes and return `{ views, tagCount, deletedDrafts, deletedComment }`:

1. Add 1 view to post **2** with **increment**. `views` = the new value.
2. **upsert** the tag `graphql` **twice** (it must not fail or duplicate). `tagCount` = number of tags after.
3. **deleteMany** all unpublished posts. `deletedDrafts` = the count.
4. **delete** comment **7**. `deletedComment` = its `text`.


Your code is the body of an async function on a fresh copy of the sample database. It can use: `prisma, Prisma`. `return` the value the task asks for.

### hints
1. `update({ where: { id: 2 }, data: { views: { increment: 1 } } })` returns the updated post. `deleteMany` returns `{ count }`. `delete` returns the deleted row.
