# ORM interview questions

## What is an ORM? What are the pros and cons?

An ORM (Object-Relational Mapper) maps database **tables to classes/objects** and writes the SQL for you.
**Pros:** less boilerplate, type safety (Prisma, Drizzle), relations and migrations in one tool, safe parameters by default (no SQL injection), easier to switch databases.
**Cons:** it can hide slow queries (N+1, over-fetching), complex reports are hard to express, and you still need to understand SQL to debug it.
I use the ORM for 90% of the work and raw SQL for the hard 10%.

## ORM vs query builder vs raw SQL vs ODM — what is the difference?

- **Raw SQL** (`pg`, `mysql2`): full control, no abstraction, you map rows yourself.
- **Query builder** (Knex, Kysely, Drizzle's core API): you build SQL with functions, close to SQL, little magic.
- **ORM** (Prisma, TypeORM, Sequelize): models, relations, change tracking or a typed client on top.
- **ODM** (Mongoose): the same idea for a **document** database like MongoDB — documents instead of rows.

## What is the N+1 problem? How do you fix it in Prisma and in Mongoose?

You run **1 query** for a list, then **1 more query per item** to load a relation — N+1 round trips. With 1000 rows that is 1001 queries.
**Prisma:** use `include` / nested `select` (Prisma batches it into one extra query with `IN`), or load the ids and use `where: { id: { in: ids } }`. Enable query logging to see it.
**Mongoose:** use `populate()` (one extra `$in` query per path) or an aggregation with `$lookup` (one command). Never call `findById` inside a loop.

## In Prisma, what is the difference between select and include?

`include` returns **all scalar fields** of the model **plus** the relations you name.
`select` returns **only the fields you list** (you can select relations too, with their own nested select).
You cannot use both at the same level. I use `select` for API responses to avoid **over-fetching** (for example, never send `password`).

## prisma migrate dev vs migrate deploy vs db push — when do you use each?

- **`migrate dev`** (development): compares the schema with the DB, **creates a new SQL migration file**, applies it, and runs `generate`. It may reset the dev DB.
- **`migrate deploy`** (CI / production): **only applies** migration files that are not applied yet. It never creates files and never resets.
- **`db push`**: syncs the schema to the DB **without migration files**. Good for prototypes and tests, not for production history.
The migration files are committed to git and reviewed like code.

## What does prisma generate do?

It reads `schema.prisma` and **generates the Prisma Client** (JS + TypeScript types) into `node_modules/.prisma/client` (or your `output` folder).
You run it after every schema change; `migrate dev` runs it for you, and many projects run it in `postinstall` or in the Docker build.
If you forget it, the types and the client do not match the schema.

## Prisma transactions: sequential $transaction([...]) vs interactive $transaction(async tx => ...)?

**Sequential (array):** you pass a list of queries; they run in order in one transaction. Simple, but a query cannot use the result of the previous one.
**Interactive (callback):** you get `tx`; you can read, add logic and decide. If the callback **throws**, everything **rolls back**. Use `tx`, not `prisma`, inside — otherwise the query runs outside the transaction.
Keep interactive transactions short (default timeout 5 s). You can set `isolationLevel` (for example `Serializable`).
For simple counters, an atomic update like `{ increment: 1 }` often avoids a transaction.

## What are transaction isolation levels?

They define **what one transaction can see of another** running at the same time.
**Read Uncommitted** (dirty reads), **Read Committed** (Postgres default: you see only committed data), **Repeatable Read** (MySQL InnoDB default: same row reads the same inside the transaction), **Serializable** (as if transactions ran one by one; safest, may fail with serialization errors you must retry).
Higher isolation = fewer anomalies but more locking/retries.

## $queryRaw vs $queryRawUnsafe — why is one unsafe?

`$queryRaw` is a **tagged template**: `` prisma.$queryRaw`SELECT * FROM User WHERE email = ${email}` ``. Each `${}` becomes a **bind parameter** (`?` / `$1`), so user input is never treated as SQL.
`$queryRawUnsafe(string)` takes a **plain string**. If you build it with concatenation, input like `x' OR '1'='1` changes the query — **SQL injection**.
Use `$queryRawUnsafe` only with positional parameters (`$queryRawUnsafe(sql, value)`), never with concatenated input.

## Offset pagination vs cursor pagination?

**Offset** (`skip/take`, `LIMIT/OFFSET`): easy, supports "page 7". But the DB still reads and throws away the skipped rows, so deep pages are **slow**, and rows can be **duplicated or skipped** when data changes between pages.
**Cursor** (`cursor: { id }, skip: 1, take: 20`, or `WHERE id > last`): uses an index to jump to the next page — **fast at any depth** and stable. But no random "jump to page N". Good for infinite scroll and feeds.

## How do you implement soft delete?

Add a column like `deletedAt DateTime?`. "Delete" sets `deletedAt = now()` instead of removing the row. Every read must filter `deletedAt: null`.
In Prisma you can centralize this with a **client extension** (`$extends`) that rewrites queries; in TypeORM there is `@DeleteDateColumn` + `softDelete()`; Sequelize has `paranoid: true`; in Mongoose a query middleware (`pre('find')`).
Watch out for unique constraints (an email may need to be reused) and add a partial index if needed.

## Connection pooling with an ORM in serverless (Lambda, Vercel)?

Each serverless instance opens its own pool. With many instances you can hit the database **max connections** fast.
Fixes: create **one client per instance** (outside the handler, reuse it), keep `connection_limit` small (for example 1), and use an external pooler like **PgBouncer**, RDS Proxy, Prisma Accelerate or Neon's pooler.
In normal long-running servers (NestJS on a VM/container) one PrismaClient with the default pool is fine.

## How do you use Prisma in NestJS?

Create a **PrismaService** that `extends PrismaClient implements OnModuleInit`, and call `await this.$connect()` in `onModuleInit()` (and `$disconnect` on shutdown).
Put it in a **PrismaModule** (often `@Global()`) and export it. Inject `PrismaService` into your services: `constructor(private prisma: PrismaService) {}`.
There is **one** PrismaClient for the whole app, so one connection pool. For tests you can mock the service.

## TypeORM: why not use synchronize: true in production?

`synchronize: true` changes the database schema on every app start to match the entities. It can **drop columns or tables and lose data** (for example after a rename), and there is no reviewed history.
In production use **migrations**: `migration:generate` to create a file, review it, commit it, and `migration:run` in the deploy. `synchronize` is OK only for quick local prototypes and tests.

## Eager vs lazy relations (TypeORM)?

**Eager** (`{ eager: true }`): the relation is loaded **automatically** with every `find`. Convenient, but you often load data you do not need (over-fetching), and it only works with find*, not the query builder.
**Lazy** (type `Promise<User>`): the relation loads **when you await the property** — easy to cause **N+1** in a loop.
Usually best: neither; load relations **explicitly** per query (`relations: { posts: true }` or `leftJoinAndSelect`).

## Mongoose populate vs $lookup?

**populate** runs in Node: the main query, then **one extra `find` with `$in`** per populated path, then it stitches results. Easy to read, works with Mongoose documents, but it is extra round trips and you **cannot filter or sort the parent by the populated fields** in the DB.
**$lookup** is an aggregation stage — a **server-side left join** in **one command**. Better for reports and when you filter/sort/group on joined data. It returns plain objects and does not cast types.

## What does lean() do in Mongoose and when should you use it?

`.lean()` returns **plain JavaScript objects** instead of full Mongoose documents. It skips hydration (getters, setters, change tracking, `save()`, virtuals), so it uses much less memory and is faster.
Use it for **read-only** paths like API lists and reports. Do not use it when you will modify and `save()` the doc, or need virtuals/getters/defaults on read.

## In MongoDB, when do you embed and when do you reference?

**Embed** when the data is **owned by the parent**, read **together**, and **bounded** in size (profile inside user, address inside order). One read, and the write is atomic.
**Reference** when the child list can **grow without limit** (posts, comments, logs), is shared by many parents, or is often read on its own. Remember the **16 MB document limit**.
Rule of thumb: model for your **read patterns**, not for normalization.

## How do indexes help, and what are the costs?

An index is a sorted structure (a B-tree) that lets the DB **find rows without scanning the whole table/collection**. Add them for columns used in WHERE, JOIN, ORDER BY, and for foreign keys.
**Compound** indexes follow the order: equality fields, then sort, then range (ESR). Check with `EXPLAIN` / `.explain()` (Index Scan / IXSCAN vs Seq Scan / COLLSCAN).
**Costs:** extra disk and memory, and **slower writes**, because every insert/update must update each index. In Prisma: `@@index([authorId])`; in Mongoose: `schema.index({ ... })`.

## What is optimistic locking? What is __v in Mongoose?

**Optimistic locking** = no lock while reading; on update you check that the row's **version** did not change (`UPDATE ... WHERE id = ? AND version = ?`). If 0 rows changed, someone else updated first, so you retry or return 409 Conflict.
TypeORM has `@VersionColumn`; in Prisma you add a `version Int` field and do it in the `where`.
In Mongoose, `__v` is the **version key**. By default it only protects **array** changes; set `optimisticConcurrency: true` on the schema to check it on every `save()`.

## Prisma vs Drizzle vs TypeORM vs Mongoose — which do you pick?

- **Prisma:** best developer experience and type safety, clear schema file and migrations. Good default for new TypeScript/NestJS apps on SQL.
- **Drizzle:** "SQL in TypeScript", very light, no code generation, great for serverless/edge and people who think in SQL.
- **TypeORM:** classes and decorators, very common in **existing NestJS** codebases; powerful query builder but more runtime surprises.
- **Sequelize:** older JS ORM, many legacy Express apps.
- **Mongoose:** the standard for **MongoDB** in Node, with schemas, validation and middleware.
I pick by database, team experience and the existing codebase.

## How do you debug a slow query that the ORM generates?

1. **Turn on query logging** (Prisma `log: ['query']`, TypeORM `logging: true`, Mongoose `set('debug', true)`) and count the queries — look for N+1.
2. Take the slow SQL and run **EXPLAIN ANALYZE** (or `.explain('executionStats')` in Mongo) to see if it uses an index.
3. Add the missing **index**, use `select` to fetch fewer columns, paginate, or replace that one query with **raw SQL**.
4. Measure again.
