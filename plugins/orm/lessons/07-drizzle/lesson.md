---
id: drizzle
title: Drizzle
order: 7
minutes: 22
interviewWeight: 2
topics: [orm, drizzle]
---

## step drizzle-schema-select
title: Drizzle schema in TS + select / where / orderBy
kind: code
lang: javascript
check: lib
minutes: 6

### concept
Drizzle is a **TypeScript query builder with ORM features**. It is "SQL-like": if you know SQL, you can read Drizzle code.

There is **no schema language** and **no code generation**. The schema is plain TypeScript. Your types come straight from it.

## The schema (from `src/orms/drizzle-schema.js`)

```ts
import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  city: text('city').notNull(),
  createdAt: text('created_at').notNull(),   // TS name  -> SQL column name
});

export const posts = sqliteTable('posts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  title: text('title').notNull(),
  published: integer('published', { mode: 'boolean' }).notNull().default(false),
  views: integer('views').notNull().default(0),
  authorId: integer('author_id').notNull().references(() => users.id),
});
```

- The **first argument** (`'author_id'`) is the **SQL column name**. The **object key** (`authorId`) is the name in your TS code. This is how you map snake_case columns to camelCase code.
- For Postgres you use `pgTable` from `drizzle-orm/pg-core`, with `serial`, `varchar`, `boolean`, `timestamp`.
- Types: `typeof users.$inferSelect` is the row type, `typeof users.$inferInsert` is the insert type.

## Select

```js
// SELECT * FROM users WHERE city = 'Pune' ORDER BY name
await db.select().from(users).where(eq(users.city, 'Pune')).orderBy(asc(users.name));

// Only some columns (like Prisma "select"):
await db.select({ id: users.id, name: users.name }).from(users);

// Many conditions
await db.select().from(posts).where(and(eq(posts.published, true), gt(posts.views, 100)));
```

Operators are **functions** you import: `eq, ne, gt, gte, lt, lte, like, inArray, isNull, and, or, not`. Sort with `asc()` / `desc()`. Paginate with `.limit()` and `.offset()`.

Look at the SQL panel after you run: the SQL is almost exactly your code.

### interview
Drizzle is a lightweight, type-safe TypeScript ORM. The schema is plain TS code, so there is no generate step. Queries look like SQL, so there is no magic: one call is one SQL query. It works well in serverless and edge, because it has no query engine binary.

### task
Return the **published** posts that have **at least 100 views**, sorted by views (highest first).

Return only three fields per post: `id`, `title`, `views`.


Your code is the body of an async function on a fresh copy of the sample database. It can use: `db, users, profiles, posts, tags, postTags, comments, eq, ne, and, or, not, gt, gte, lt, lte, like, inArray, isNull, isNotNull, desc, asc, count, sum, avg, sql`. `return` the value the task asks for.

### hints
1. Use `db.select({ id: posts.id, ... })`, then `.where(and(eq(posts.published, true), gte(posts.views, 100)))` and `.orderBy(desc(posts.views))`.

## step drizzle-insert-join
title: Drizzle insert … returning + joins
kind: code
lang: javascript
check: lib
minutes: 6

### concept
## Insert

```js
const [post] = await db.insert(posts)
  .values({ title: 'Hello', authorId: 1 })
  .returning({ id: posts.id, title: posts.title });   // INSERT ... RETURNING
```

- `.values()` takes one object or an array (bulk insert).
- `.returning()` gives back the new rows (Postgres and SQLite). MySQL has no RETURNING; there you read `insertId`.
- Update: `db.update(posts).set({ views: 10 }).where(eq(posts.id, 1))`
- Delete: `db.delete(posts).where(eq(posts.id, 1))`
- Upsert: `.onConflictDoUpdate({ target: users.email, set: { name: 'x' } })`

> **Careful:** `db.delete(posts)` with no `where` deletes **every** row. Drizzle does not stop you.

## Joins

Drizzle has real SQL joins: `innerJoin`, `leftJoin`, `rightJoin`, `fullJoin`.

```js
// INNER JOIN: only users that HAVE posts
await db.select({ name: users.name, title: posts.title })
  .from(users)
  .innerJoin(posts, eq(posts.authorId, users.id));

// LEFT JOIN: every user; title is null when the user has no post
await db.select({ name: users.name, title: posts.title })
  .from(users)
  .leftJoin(posts, eq(posts.authorId, users.id));
```

The join returns **flat rows** (one row per user+post pair), just like SQL. Prisma instead returns **nested objects**.

If you select without a shape (`db.select().from(users).leftJoin(...)`), each row looks like `{ users: {...}, posts: {...} | null }`.

### interview
In Drizzle I write joins myself with innerJoin or leftJoin, so I control the SQL. The result is flat rows. Inserts can use .returning() to get the new row back in the same query.

### task
Zoya (user id **5**, city Delhi) has no posts yet.

1. Insert a post for her: title **"My first post"**, `published: true`. Use `.returning()` to get its `id` and `title`.
2. Then, with a **LEFT JOIN** from `users` to `posts`, list every **Delhi** user with their post titles. Order by user id, then post id.

Return `{ newPost, rows }` where `newPost` is `{ id, title }` and `rows` is `[{ name, title }, ...]`.


Your code is the body of an async function on a fresh copy of the sample database. It can use: `db, users, profiles, posts, tags, postTags, comments, eq, ne, and, or, not, gt, gte, lt, lte, like, inArray, isNull, isNotNull, desc, asc, count, sum, avg, sql`. `return` the value the task asks for.

### hints
1. `const [newPost] = await db.insert(posts).values({...}).returning({ id: posts.id, title: posts.title })`. Then `.leftJoin(posts, eq(posts.authorId, users.id)).where(eq(users.city, "Delhi")).orderBy(asc(users.id), asc(posts.id))`.

## step drizzle-relational
title: Drizzle relational queries (db.query … with)
kind: code
lang: javascript
check: lib
minutes: 6

### concept
Joins give flat rows. Often you want **nested objects** (user → posts), like Prisma's `include`. Drizzle has a second API for this: **relational queries**.

First you declare relations next to the tables (only needed for this API):

```ts
export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(profiles),
  posts: many(posts),
}));
export const postsRelations = relations(posts, ({ one, many }) => ({
  author: one(users, { fields: [posts.authorId], references: [users.id] }),
  postTags: many(postTags),        // n-m goes through the join table
}));
```

Then you pass the schema to `drizzle(client, { schema })` and query with `db.query`:

```js
await db.query.users.findMany({
  columns: { name: true },                     // like Prisma select
  where: eq(users.city, 'Pune'),
  with: {                                      // like Prisma include
    posts: { columns: { title: true }, where: eq(posts.published, true) },
  },
});
// also: db.query.users.findFirst({ ... })
// n-m:  with: { postTags: { with: { tag: true } } }
```

## Why this matters: number of queries

- Drizzle turns the whole tree into **one SQL query** (it uses JSON sub-queries / lateral joins).
- Prisma (by default) sends **one query per relation level** and joins the data in memory.
- A **loop** that queries per user sends **1 + N** queries — the **N+1 problem**.

Run the starter and count the queries in the SQL panel. Then fix it.

### interview
Drizzle has two APIs: the SQL-like core API with explicit joins, and the relational query API, db.query with 'with', which returns nested objects. The relational API always compiles to a single SQL statement, so it avoids N+1.

### task
The starter returns the right data, but it has the **N+1 problem** (1 query for users + 1 per user).

Rewrite it with **one** `db.query.users.findMany` call. Return the **Pune** users (only `name`) with their **published** posts (only `title`), users ordered by id, posts ordered by id.

Expected shape: `[{ name: 'Asha', posts: [{ title: ... }, ...] }, { name: 'Kiran', posts: [...] }]`


Your code is the body of an async function on a fresh copy of the sample database. It can use: `db, users, profiles, posts, tags, postTags, comments, eq, ne, and, or, not, gt, gte, lt, lte, like, inArray, isNull, isNotNull, desc, asc, count, sum, avg, sql`. `return` the value the task asks for.

### hints
1. `db.query.users.findMany({ columns: { name: true }, where: eq(users.city, "Pune"), orderBy: [asc(users.id)], with: { posts: { columns: { title: true }, where: eq(posts.published, true), orderBy: [asc(posts.id)] } } })`

## step drizzle-kit
title: drizzle-kit migrations + Drizzle vs Prisma
kind: read
minutes: 4

### concept
## drizzle-kit (the CLI)

Your schema is TS code. **drizzle-kit** compares it with the database and writes SQL migrations.

```ts
// drizzle.config.ts
import { defineConfig } from 'drizzle-kit';
export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',            // migration files go here
  dialect: 'postgresql',
  dbCredentials: { url: process.env.DATABASE_URL },
});
```

| Command | What it does | When |
|---|---|---|
| `drizzle-kit generate` | Diff schema → new **SQL file** in `./drizzle` | Dev. Commit the file. |
| `drizzle-kit migrate` | Apply pending SQL files to the DB | CI / production |
| `drizzle-kit push` | Push schema straight to the DB, **no file** | Quick prototyping only |
| `drizzle-kit pull` | Read an existing DB → write a TS schema | Adopting an old database |
| `drizzle-kit studio` | Web UI to browse data | Dev |

Same idea as Prisma: `generate` ≈ `prisma migrate dev`, `migrate` ≈ `prisma migrate deploy`, `push` ≈ `prisma db push`.

You can also run migrations from code: `migrate(db, { migrationsFolder: './drizzle' })` from `drizzle-orm/node-postgres/migrator`.

## Aggregates and raw SQL

```js
db.select({ author: users.name, posts: count(posts.id) })
  .from(users).leftJoin(posts, eq(posts.authorId, users.id))
  .groupBy(users.id);

// The escape hatch: the sql template. Values become parameters (safe).
db.select({ n: sql`count(*)` }).from(users).where(sql`${users.city} = ${city}`);
```

## Drizzle vs Prisma

| | Prisma | Drizzle |
|---|---|---|
| Schema | `schema.prisma` (own language) | TypeScript code |
| Types | Generated (`prisma generate`) | Inferred, no generate step |
| Query style | Object API (`findMany({ where, include })`) | SQL-like builder + relational API |
| Relations | One query per relation level (default) | One SQL query |
| Runtime | Query engine (Rust; newer versions are TS-only) | Thin JS layer, very small |
| Learning curve | Very easy | Easy if you know SQL |
| Best for | Fast, safe CRUD, teams, NestJS | SQL lovers, serverless/edge, full control |

Run the demo on the right: posts per author with `count` and `groupBy`.


### The demo code

```js
// Demo: posts per author (LEFT JOIN + GROUP BY + COUNT). Run it and look at the SQL.
const perAuthor = await db
  .select({ author: users.name, posts: count(posts.id) })
  .from(users)
  .leftJoin(posts, eq(posts.authorId, users.id))
  .groupBy(users.id)
  .orderBy(desc(count(posts.id)), asc(users.name));

// Raw SQL with the sql template (values are sent as parameters)
const city = 'Pune';
const [pune] = await db.select({ n: sql`count(*)` }).from(users).where(sql`${users.city} = ${city}`);

return { perAuthor, usersInPune: pune.n };
```

### interview
With Drizzle I use drizzle-kit generate to create SQL migration files from my TS schema, commit them, and run drizzle-kit migrate in CI. push is only for prototyping. Compared to Prisma, Drizzle has no generate step and no engine, and its queries map one-to-one to SQL.
