---
id: compare
title: Compare
order: 11
minutes: 4
interviewWeight: 2
topics: [orm, prisma]
---

## step compare-orms
title: Prisma vs Drizzle vs TypeORM vs Sequelize vs Mongoose
kind: read
minutes: 4

### concept
## The table

| | **Prisma** | **Drizzle** | **TypeORM** | **Sequelize** | **Mongoose** |
|---|---|---|---|---|---|
| Kind | ORM, own schema language | TS query builder + light ORM | Classic ORM (Data Mapper + Active Record) | Classic ORM (Active Record) | ODM for MongoDB |
| Schema | `schema.prisma` (+ `generate`) | TS code (`pgTable`) | classes + decorators | `define()` / `Model.init()` | `new Schema({...})` |
| Type safety | **Excellent** (generated, even for `select` shapes) | **Excellent** (inferred from TS schema) | Medium (entities typed, query builder strings are not) | Weak (needs extra typing work) | Medium (`InferSchemaType`) |
| Migrations | `migrate dev` / `deploy`, SQL files | `drizzle-kit generate` / `migrate` / `push` | `migration:generate` / `run` (and `synchronize` — dev only) | `sequelize-cli` migrations, written by hand | None needed (schemaless); write scripts for data changes |
| Raw SQL escape hatch | `$queryRaw`, `$executeRaw`, TypedSQL | `sql` tagged template, everywhere | `query()`, QueryBuilder | `sequelize.query()` | `aggregate()`, native driver |
| Relations loading | `include` / `select` (separate queries, or `join` strategy) | joins, or `db.query` `with` (one SQL query) | `relations`, QueryBuilder joins, eager / lazy | `include` (JOINs) | `populate()` (extra query) or `$lookup` |
| Performance | Good; Rust engine removed in Prisma 7 (TS client) | Very good, thin layer, serverless/edge friendly | Good; easy to make N+1 with lazy relations | OK | Good; `lean()` for reads |
| Learning curve | **Easy** | Easy if you know SQL | Medium–hard (many ways to do one thing) | Medium | Easy |
| NestJS fit | Very good (`PrismaService`) | Good (custom provider) | **Official** `@nestjs/typeorm` | `@nestjs/sequelize` | **Official** `@nestjs/mongoose` |
| Databases | Postgres, MySQL, SQLite, SQL Server, Mongo, CockroachDB | Postgres, MySQL, SQLite (+ serverless drivers) | Many SQL + Mongo (limited) | Postgres, MySQL, SQLite, MSSQL | MongoDB only |

## When would you pick which?

- **Prisma** — a new TypeScript backend where team speed and type safety matter most. Great DX, great docs, clear migrations. Less good for very complex SQL (use `$queryRaw`).
- **Drizzle** — you like SQL and want zero magic, small bundles, serverless / edge (Cloudflare Workers, Vercel). One call = one query.
- **TypeORM** — an existing NestJS / enterprise codebase, or a team coming from Java Hibernate / C# Entity Framework (decorators, repositories, unit of work).
- **Sequelize** — older Node.js (JavaScript) projects; you meet it in legacy code more than you choose it today.
- **Mongoose** — MongoDB with a schema, validation, middleware and `populate`. Prisma can also talk to Mongo, but Mongoose is the standard.
- **Raw SQL / Kysely / Knex** — heavy reporting, analytics, or when you need every database feature.

## A good interview answer shape

1. Name the trade-off (productivity and safety vs control and performance).
2. Say what you used and **one real problem** you solved (for example an N+1 you found in the query log).
3. Say you always check the SQL the ORM sends, and you use raw SQL when it is the better tool.

## Demo

The demo runs the **same question** ("published posts with more than 100 views, with the author's name") in Prisma. Compare it in your head with the Drizzle, TypeORM, Sequelize and Mongoose versions you wrote in the lessons.


### The demo code

```js
return prisma.post.findMany({
  where: { published: true, views: { gt: 100 } },
  orderBy: { views: 'desc' },
  select: { title: true, views: true, author: { select: { name: true } } },
});

/* The same in the other ORMs (for reading):

Drizzle:   db.select({ title: posts.title, views: posts.views, author: users.name })
             .from(posts).innerJoin(users, eq(posts.authorId, users.id))
             .where(and(eq(posts.published, true), gt(posts.views, 100))).orderBy(desc(posts.views))

TypeORM:   dataSource.getRepository(Post).find({
             where: { published: true, views: MoreThan(100) }, relations: { author: true },
             order: { views: 'DESC' } })

Sequelize: Post.findAll({ where: { published: true, views: { [Op.gt]: 100 } },
             include: [{ model: User, as: 'author', attributes: ['name'] }], order: [['views', 'DESC']] })

Mongoose:  Post.find({ published: true, views: { $gt: 100 } }).sort({ views: -1 })
             .select('title views author').populate('author', 'name').lean()
*/
```

### interview
I pick the tool for the project. For a new TypeScript API I like Prisma for its type safety, migrations and developer experience. If I want SQL-like control or I deploy to serverless or edge, Drizzle. In an existing NestJS enterprise codebase, TypeORM is common and officially supported. Sequelize I mostly meet in older JavaScript projects. For MongoDB I use Mongoose. With any ORM I watch the generated SQL and drop to raw SQL for complex reports.
