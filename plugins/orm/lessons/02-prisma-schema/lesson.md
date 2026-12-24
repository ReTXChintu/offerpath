---
id: prisma-schema
title: Prisma: Schema
order: 2
minutes: 10
interviewWeight: 2
topics: [orm, prisma]
---

## step prisma-schema
title: schema.prisma: models, fields, attributes, relations
kind: code
lang: prisma
check: lib
minutes: 6

### concept
In Prisma, **one file** describes your database: `prisma/schema.prisma`. It has three parts:

```prisma
generator client {              // what to generate: the JS/TS client
  provider = "prisma-client-js"
}

datasource db {                 // which database
  provider = "postgresql"       // or "mysql", "sqlite", "sqlserver", "mongodb"
  url      = env("DATABASE_URL")
}

model User { ... }              // one model = one table
```

## Fields and types

Each line in a model is a **field**: `name  Type  @attributes`.

- Scalar types: `String`, `Int`, `BigInt`, `Float`, `Decimal`, `Boolean`, `DateTime`, `Json`, `Bytes`.
- `?` means optional (nullable): `bio String?`. `[]` means a list: `posts Post[]`.

## Attributes

| Attribute | Meaning |
|---|---|
| `@id` | primary key |
| `@default(autoincrement())` / `@default(uuid())` / `@default(now())` | default value |
| `@unique` | unique constraint (and index) |
| `@updatedAt` | Prisma sets the time on every update |
| `@map("user_id")` / `@@map("users")` | different column / table name in the database |
| `@relation(fields: [authorId], references: [id])` | this side holds the **foreign key** |
| `@@index([authorId])` | a normal index (block attribute, two `@`) |
| `@@unique([a, b])` / `@@id([a, b])` | compound unique / compound primary key |

## Relations (our playground schema)

```prisma
model User {
  id      Int      @id @default(autoincrement())
  email   String   @unique
  profile Profile?          // 1-1: the "other side", no foreign key here
  posts   Post[]            // 1-n: a list, no foreign key here
}

model Profile {
  id     Int  @id @default(autoincrement())
  user   User @relation(fields: [userId], references: [id])
  userId Int  @unique       // FK + @unique  =>  one-to-one
}

model Post {
  id       Int   @id @default(autoincrement())
  author   User  @relation(fields: [authorId], references: [id], onDelete: Cascade)
  authorId Int              // FK without @unique  =>  one-to-many
  tags     Tag[]            // many-to-many (implicit)
  @@index([authorId])       // index the FK: Prisma does NOT do it for you on Postgres
}

model Tag {
  id    Int    @id @default(autoincrement())
  name  String @unique
  posts Post[]              // the other side of the n-m
}
```

- **1-1**: the foreign key has `@unique`.
- **1-n**: the foreign key is on the "many" side. The "one" side has a list (`Post[]`).
- **n-m implicit**: both sides have a list. Prisma makes a hidden join table `_PostToTag` (columns `A`, `B`). Easy, but you cannot add columns to it.
- **n-m explicit**: you write the join model yourself. Use it when the link has data (for example `assignedAt`):

```prisma
model PostTag {
  post       Post     @relation(fields: [postId], references: [id])
  postId     Int
  tag        Tag      @relation(fields: [tagId], references: [id])
  tagId      Int
  assignedAt DateTime @default(now())
  @@id([postId, tagId])
}
```

The relation fields (`author`, `posts`) do **not** exist in the database. Only the scalar FK (`authorId`) is a real column.

### interview
In Prisma the schema.prisma file is the single source of truth. Each model is a table. The side with @relation(fields, references) holds the foreign key. A foreign key with @unique makes it one-to-one; without it, one-to-many. Many-to-many can be implicit — Prisma creates the join table — or explicit, when the link itself needs extra columns. I add @@index on foreign keys, because Postgres does not index them automatically.

### task
Write the schema for a small **library**. Press **Run** to run `prisma validate`; **Check** also tests the design.

1. `Author`: `id` (autoincrement), `name`, `email` (**unique**).
2. `AuthorBio`: `id`, `text`, and a **one-to-one** link to Author (`authorId`).
3. `Book`: `id`, `title`, `isbn` (**unique**), `published` (Boolean, **default false**), and a **one-to-many** link to Author (`authorId`). Add an **index** on `authorId`.
4. `Category`: `id`, `name` (unique), and an **implicit many-to-many** with Book (`books` on Category, `categories` on Book).

### hints
1. 1-1: `authorId Int @unique` plus `author Author @relation(fields: [authorId], references: [id])`, and `bio AuthorBio?` on Author. 1-n: same but **without** `@unique`, and `books Book[]` on Author. n-m: `categories Category[]` on Book and `books Book[]` on Category. Index: `@@index([authorId])` inside Book.

## step prisma-migrations
title: Migrations: migrate dev vs migrate deploy (read-only)
kind: read
minutes: 4

### concept
A **migration** is a SQL file that changes the database from one version to the next. You commit it to git, like code.

## The commands

| Command | Where | What it does |
|---|---|---|
| `prisma migrate dev --name add_bio` | **your laptop** | Compares schema.prisma with the last migration, **writes a new SQL file** in `prisma/migrations/2026..._add_bio/migration.sql`, applies it, runs `prisma generate`. Uses a temporary **shadow database** to detect drift. May ask to **reset** (drop data) if something is out of sync. |
| `prisma migrate deploy` | **CI / production** | Applies all **pending** migration files, in order. Never creates new files, never resets, never asks questions. Safe for prod. |
| `prisma migrate reset` | laptop | Drops the DB, re-applies all migrations, runs the seed. |
| `prisma migrate status` | anywhere | Which migrations are applied / pending. |
| `prisma db push` | prototypes | Makes the DB match the schema **without** migration files. Fast, but no history. (This playground uses it to build its template DB.) |
| `prisma generate` | after every schema change | Regenerates the typed client in `node_modules/@prisma/client`. `migrate dev` does it for you. |
| `prisma db seed` | laptop / CI | Runs your seed script. |

## What a migration file looks like

```sql
-- prisma/migrations/20260101120000_add_profile/migration.sql
CREATE TABLE "Profile" (
    "id" SERIAL NOT NULL,
    "bio" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    CONSTRAINT "Profile_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Profile_userId_key" ON "Profile"("userId");
ALTER TABLE "Profile" ADD CONSTRAINT "Profile_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

Prisma stores which files ran in a table called `_prisma_migrations` (name + checksum). **Never edit a migration that already ran in production** — the checksum changes. Make a new one.

## Real-world tips

- Renaming a field: Prisma sees "drop column + add column" and **loses data**. Use `migrate dev --create-only`, then edit the SQL to `ALTER TABLE ... RENAME COLUMN`.
- Adding a required column to a table with rows: give it a `@default`, or do it in 3 steps (add nullable → backfill → make required).
- Deploy pipeline: `npm ci` → `prisma generate` → `prisma migrate deploy` → start the app.

## Demo

Run the demo. It lists the real tables in this database. Note `_PostToTag`: the hidden join table of the implicit many-to-many.


### The demo code

```js
// List the tables Prisma created (SQLite keeps them in sqlite_master)
const tables = await prisma.$queryRaw`
  SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`;

// The columns of the Post table
const postColumns = await prisma.$queryRaw`SELECT name, type, "notnull" FROM pragma_table_info('Post')`;

return { tables: tables.map((t) => t.name), postColumns };
```

### interview
migrate dev is for development: it creates a new migration file from my schema changes and applies it, and it can reset the dev database. migrate deploy is for CI and production: it only applies the pending migration files, in order, with no prompts and no resets. db push syncs the schema without migration files, which is fine for prototypes but not for production. And I never edit a migration after it ran in production.
