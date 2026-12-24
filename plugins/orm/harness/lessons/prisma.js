// Prisma lessons. In lesson text, ~ becomes a backtick (so markdown code can
// live inside JS template strings). Starter/solution strings are real JS.
import { basics, wantArray, show, same, pick } from './helpers.js';

const md = (s) => s.replace(/~/g, '`');
const G = (s) => `Prisma · ${s}`;

// --- helpers for the schema exercise ---------------------------------------
const stripComments = (s) => s.replace(/\/\/.*$/gm, '');
const block = (schema, name) => {
  const m = stripComments(schema).match(new RegExp(`model\\s+${name}\\s*\\{([\\s\\S]*?)\\n\\s*\\}`));
  return m ? m[1] : null;
};

export default [
  // ---------------------------------------------------------------- schema
  {
    id: 'prisma-schema',
    orm: 'prisma-schema',
    group: G('Schema'),
    title: 'schema.prisma: models, fields, attributes, relations',
    body: md(`
In Prisma, **one file** describes your database: ~prisma/schema.prisma~. It has three parts:

~~~prisma
generator client {              // what to generate: the JS/TS client
  provider = "prisma-client-js"
}

datasource db {                 // which database
  provider = "postgresql"       // or "mysql", "sqlite", "sqlserver", "mongodb"
  url      = env("DATABASE_URL")
}

model User { ... }              // one model = one table
~~~

## Fields and types

Each line in a model is a **field**: ~name  Type  @attributes~.

- Scalar types: ~String~, ~Int~, ~BigInt~, ~Float~, ~Decimal~, ~Boolean~, ~DateTime~, ~Json~, ~Bytes~.
- ~?~ means optional (nullable): ~bio String?~. ~[]~ means a list: ~posts Post[]~.

## Attributes

| Attribute | Meaning |
|---|---|
| ~@id~ | primary key |
| ~@default(autoincrement())~ / ~@default(uuid())~ / ~@default(now())~ | default value |
| ~@unique~ | unique constraint (and index) |
| ~@updatedAt~ | Prisma sets the time on every update |
| ~@map("user_id")~ / ~@@map("users")~ | different column / table name in the database |
| ~@relation(fields: [authorId], references: [id])~ | this side holds the **foreign key** |
| ~@@index([authorId])~ | a normal index (block attribute, two ~@~) |
| ~@@unique([a, b])~ / ~@@id([a, b])~ | compound unique / compound primary key |

## Relations (our playground schema)

~~~prisma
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
~~~

- **1-1**: the foreign key has ~@unique~.
- **1-n**: the foreign key is on the "many" side. The "one" side has a list (~Post[]~).
- **n-m implicit**: both sides have a list. Prisma makes a hidden join table ~_PostToTag~ (columns ~A~, ~B~). Easy, but you cannot add columns to it.
- **n-m explicit**: you write the join model yourself. Use it when the link has data (for example ~assignedAt~):

~~~prisma
model PostTag {
  post       Post     @relation(fields: [postId], references: [id])
  postId     Int
  tag        Tag      @relation(fields: [tagId], references: [id])
  tagId      Int
  assignedAt DateTime @default(now())
  @@id([postId, tagId])
}
~~~

The relation fields (~author~, ~posts~) do **not** exist in the database. Only the scalar FK (~authorId~) is a real column.
`),
    say: md(`"In Prisma the schema.prisma file is the single source of truth. Each model is a table. The side with @relation(fields, references) holds the foreign key. A foreign key with @unique makes it one-to-one; without it, one-to-many. Many-to-many can be implicit — Prisma creates the join table — or explicit, when the link itself needs extra columns. I add @@index on foreign keys, because Postgres does not index them automatically."`),
    task: md(`
Write the schema for a small **library**. Press **Run** to run ~prisma validate~; **Check** also tests the design.

1. ~Author~: ~id~ (autoincrement), ~name~, ~email~ (**unique**).
2. ~AuthorBio~: ~id~, ~text~, and a **one-to-one** link to Author (~authorId~).
3. ~Book~: ~id~, ~title~, ~isbn~ (**unique**), ~published~ (Boolean, **default false**), and a **one-to-many** link to Author (~authorId~). Add an **index** on ~authorId~.
4. ~Category~: ~id~, ~name~ (unique), and an **implicit many-to-many** with Book (~books~ on Category, ~categories~ on Book).
`),
    starter: `generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "sqlite"
  url      = "file:./dev.db"
}

model Author {
  id    Int    @id @default(autoincrement())
  name  String
  email String @unique
  // TODO: the other side of the 1-1 (bio) and the 1-n (books)
}

// TODO: model AuthorBio  (1-1 with Author)

model Book {
  id    Int    @id @default(autoincrement())
  title String
  // TODO: isbn (unique), published (default false)
  // TODO: author relation + authorId, and an index on authorId
  // TODO: categories (implicit many-to-many)
}

// TODO: model Category
`,
    solution: `generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "sqlite"
  url      = "file:./dev.db"
}

model Author {
  id    Int        @id @default(autoincrement())
  name  String
  email String     @unique
  bio   AuthorBio?
  books Book[]
}

model AuthorBio {
  id       Int    @id @default(autoincrement())
  text     String
  author   Author @relation(fields: [authorId], references: [id])
  authorId Int    @unique
}

model Book {
  id         Int        @id @default(autoincrement())
  title      String
  isbn       String     @unique
  published  Boolean    @default(false)
  author     Author     @relation(fields: [authorId], references: [id])
  authorId   Int
  categories Category[]

  @@index([authorId])
}

model Category {
  id    Int    @id @default(autoincrement())
  name  String @unique
  books Book[]
}
`,
    hint: md('1-1: ~authorId Int @unique~ plus ~author Author @relation(fields: [authorId], references: [id])~, and ~bio AuthorBio?~ on Author. 1-n: same but **without** ~@unique~, and ~books Book[]~ on Author. n-m: ~categories Category[]~ on Book and ~books Book[]~ on Category. Index: ~@@index([authorId])~ inside Book.'),
    check(ctx) {
      if (!ctx.result?.valid) return `prisma validate found a problem:\n\n${(ctx.result?.output || '').split('\n').slice(0, 8).join('\n')}`;
      const s = ctx.code;
      const author = block(s, 'Author'); const bio = block(s, 'AuthorBio'); const book = block(s, 'Book'); const cat = block(s, 'Category');
      if (!bio) return 'Add a model AuthorBio.';
      if (!cat) return 'Add a model Category.';
      if (!/isbn\s+String\s+[^\n]*@unique/.test(book)) return 'Book.isbn must be a String with @unique.';
      if (!/published\s+Boolean\s+[^\n]*@default\(false\)/.test(book)) return 'Book.published must be Boolean @default(false).';
      if (!/@relation\(\s*fields:\s*\[\s*authorId\s*\]\s*,\s*references:\s*\[\s*id\s*\]/.test(book)) return 'Book needs author Author @relation(fields: [authorId], references: [id]).';
      if (/authorId\s+Int\s+[^\n]*@unique/.test(book)) return 'Book.authorId must NOT be @unique — one author has many books.';
      if (!/@@index\(\s*\[\s*authorId\s*\]\s*\)/.test(book)) return 'Add @@index([authorId]) inside Book.';
      if (!/authorId\s+Int\s+[^\n]*@unique/.test(bio)) return 'AuthorBio.authorId needs @unique — that is what makes it one-to-one.';
      if (!/\w+\s+AuthorBio\?/.test(author)) return 'Author needs the other side of the 1-1: bio AuthorBio?';
      if (!/\w+\s+Book\[\]/.test(author)) return 'Author needs the other side of the 1-n: books Book[]';
      if (!/\w+\s+Category\[\]/.test(book) || !/\w+\s+Book\[\]/.test(cat)) return 'For implicit many-to-many put categories Category[] on Book and books Book[] on Category.';
      if (!/name\s+String\s+[^\n]*@unique/.test(cat)) return 'Category.name should be @unique.';
    },
    success: 'Valid and well designed. With `prisma migrate dev` this would become 5 tables (Prisma adds the hidden join table `_BookToCategory`).',
  },

  // ---------------------------------------------------------------- migrations (read-only)
  {
    id: 'prisma-migrations',
    orm: 'prisma',
    readOnly: true,
    group: G('Schema'),
    title: 'Migrations: migrate dev vs migrate deploy (read-only)',
    body: md(`
A **migration** is a SQL file that changes the database from one version to the next. You commit it to git, like code.

## The commands

| Command | Where | What it does |
|---|---|---|
| ~prisma migrate dev --name add_bio~ | **your laptop** | Compares schema.prisma with the last migration, **writes a new SQL file** in ~prisma/migrations/2026..._add_bio/migration.sql~, applies it, runs ~prisma generate~. Uses a temporary **shadow database** to detect drift. May ask to **reset** (drop data) if something is out of sync. |
| ~prisma migrate deploy~ | **CI / production** | Applies all **pending** migration files, in order. Never creates new files, never resets, never asks questions. Safe for prod. |
| ~prisma migrate reset~ | laptop | Drops the DB, re-applies all migrations, runs the seed. |
| ~prisma migrate status~ | anywhere | Which migrations are applied / pending. |
| ~prisma db push~ | prototypes | Makes the DB match the schema **without** migration files. Fast, but no history. (This playground uses it to build its template DB.) |
| ~prisma generate~ | after every schema change | Regenerates the typed client in ~node_modules/@prisma/client~. ~migrate dev~ does it for you. |
| ~prisma db seed~ | laptop / CI | Runs your seed script. |

## What a migration file looks like

~~~sql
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
~~~

Prisma stores which files ran in a table called ~_prisma_migrations~ (name + checksum). **Never edit a migration that already ran in production** — the checksum changes. Make a new one.

## Real-world tips

- Renaming a field: Prisma sees "drop column + add column" and **loses data**. Use ~migrate dev --create-only~, then edit the SQL to ~ALTER TABLE ... RENAME COLUMN~.
- Adding a required column to a table with rows: give it a ~@default~, or do it in 3 steps (add nullable → backfill → make required).
- Deploy pipeline: ~npm ci~ → ~prisma generate~ → ~prisma migrate deploy~ → start the app.

## Demo

Run the demo. It lists the real tables in this database. Note ~_PostToTag~: the hidden join table of the implicit many-to-many.
`),
    say: md(`"migrate dev is for development: it creates a new migration file from my schema changes and applies it, and it can reset the dev database. migrate deploy is for CI and production: it only applies the pending migration files, in order, with no prompts and no resets. db push syncs the schema without migration files, which is fine for prototypes but not for production. And I never edit a migration after it ran in production."`),
    task: md('Nothing to solve. **Run** the demo, read the tables, then click **Mark as done**.'),
    starter: `// List the tables Prisma created (SQLite keeps them in sqlite_master)
const tables = await prisma.$queryRaw\`
  SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name\`;

// The columns of the Post table
const postColumns = await prisma.$queryRaw\`SELECT name, type, "notnull" FROM pragma_table_info('Post')\`;

return { tables: tables.map((t) => t.name), postColumns };
`,
    hint: '',
  },

  // ---------------------------------------------------------------- CRUD: create
  {
    id: 'prisma-create',
    orm: 'prisma',
    group: G('CRUD'),
    title: 'create: nested create and connect',
    body: md(`
## create

~~~js
const user = await prisma.user.create({
  data: { email: 'neha@example.com', name: 'Neha', city: 'Bengaluru' },
});
~~~

~create~ returns the new row (with its ~id~). ~createMany({ data: [...] })~ inserts many rows in one query, and returns only ~{ count }~.

## Nested writes: create related rows in the same call

~~~js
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
~~~

- ~create~ – make a new related row.
- ~connect~ – link to a row that **already exists** (by ~id~ or any ~@unique~ field).
- ~connectOrCreate~ – connect if it exists, else create it.

Prisma runs a nested write **in one transaction**: if one part fails, nothing is saved.

## Errors you should know

- ~P2002~ – unique constraint failed (email already used).
- ~P2025~ – record to connect/update/delete was not found.
- ~P2003~ – foreign key constraint failed.
`),
    say: md(`"With nested writes I can create a user, their profile and posts in one create call, and connect existing tags by a unique field. Prisma runs it in a transaction, so it is all or nothing. connect links an existing row, create makes a new one, and connectOrCreate does either."`),
    task: md(`
In **one** ~prisma.user.create~ call, create:

- user **Neha** (~neha@example.com~, city ~Bengaluru~)
- with a **profile** (bio ~'Loves Prisma'~)
- with one **published** post ~'Hello Prisma'~ that is **connected** to the existing tags ~prisma~ and ~node~.

Return the user **including** ~profile~ and ~posts~ (with their ~tags~).
`),
    starter: `const neha = await prisma.user.create({
  data: {
    email: 'neha@example.com',
    name: 'Neha',
    city: 'Bengaluru',
    // TODO: profile: { create: ... }
    // TODO: posts: { create: [{ title, published, tags: { connect: [...] } }] }
  },
  // TODO: include profile and posts (with tags)
});
return neha;
`,
    solution: `const neha = await prisma.user.create({
  data: {
    email: 'neha@example.com',
    name: 'Neha',
    city: 'Bengaluru',
    profile: { create: { bio: 'Loves Prisma' } },
    posts: {
      create: [{
        title: 'Hello Prisma',
        published: true,
        tags: { connect: [{ name: 'prisma' }, { name: 'node' }] },
      }],
    },
  },
  include: { profile: true, posts: { include: { tags: true } } },
});
return neha;
`,
    hint: md('~profile: { create: { bio: \'Loves Prisma\' } }~ and ~tags: { connect: [{ name: \'prisma\' }, { name: \'node\' }] }~ inside the post. Then ~include: { profile: true, posts: { include: { tags: true } } }~.'),
    after: async ({ prisma }) => ({ tags: await prisma.tag.count(), users: await prisma.user.count() }),
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      const r = ctx.result;
      if (r.name !== 'Neha') return `Expected the user Neha, got ${show(r.name)}.`;
      if (!r.profile) return 'The result has no profile. Did you create it AND include it?';
      if (r.profile.bio !== 'Loves Prisma') return `Profile bio should be 'Loves Prisma', got ${show(r.profile.bio)}.`;
      if (!Array.isArray(r.posts) || r.posts.length !== 1) return `Expected 1 post in the result, got ${show(r.posts)}.`;
      const p = r.posts[0];
      if (p.title !== 'Hello Prisma' || p.published !== true) return 'The post should be "Hello Prisma" and published: true.';
      if (!Array.isArray(p.tags)) return 'Include the tags of the post: posts: { include: { tags: true } }.';
      if (!same(pick(p.tags, 'name').sort(), ['node', 'prisma'])) return `The post should have tags node and prisma, got ${show(pick(p.tags, 'name'))}.`;
      if (ctx.after.tags !== 6) return `There are now ${ctx.after.tags} tags. Use connect (link existing tags), not create.`;
      if ((ctx.code.match(/\.create\(/g) || []).length !== 1) return 'Do it in ONE prisma.user.create call (nested writes).';
    },
    success: 'One call, many rows. In the SQL panel you can see Prisma wrapped all inserts in BEGIN … COMMIT.',
  },

  // ---------------------------------------------------------------- CRUD: read
  {
    id: 'prisma-find',
    orm: 'prisma',
    group: G('CRUD'),
    title: 'findUnique vs findFirst vs findMany',
    body: md(`
| Method | Where can be | Returns | Use it for |
|---|---|---|---|
| ~findUnique({ where })~ | **only** ~@id~ / ~@unique~ fields (or a compound unique) | one object or ~null~ | get by id, by email |
| ~findFirst({ where, orderBy })~ | **any** filter | the first match or ~null~ | "the newest post of user 3" |
| ~findMany({ where, orderBy, skip, take })~ | any filter | an **array** (maybe empty) | lists |
| ~findUniqueOrThrow~ / ~findFirstOrThrow~ | same | the object, or **throws** ~P2025~ | when "not found" is an error |

~~~js
await prisma.user.findUnique({ where: { email: 'ravi@example.com' } });
await prisma.post.findFirst({ where: { authorId: 1 }, orderBy: { createdAt: 'desc' } });
await prisma.user.findMany({ where: { city: 'Delhi' } });
~~~

Why have ~findUnique~ at all? Prisma knows it can return at most one row. It can **batch** many ~findUnique~ calls made in the same tick into one query (a built-in "dataloader" — great for GraphQL resolvers). ~findFirst~ adds ~LIMIT 1~.

~findUnique({ where: { city: 'Delhi' } })~ is a **type error**: ~city~ is not unique.
`),
    say: md(`"findUnique only accepts unique fields, so it returns one record or null and Prisma can batch it. findFirst accepts any filter and returns the first match, usually with orderBy. findMany returns an array. The OrThrow variants throw P2025 when nothing is found."`),
    task: md(`
Return an object with:

- ~ravi~: the **name** of the user with email ~ravi@example.com~ (use **findUnique**)
- ~newestInDelhi~: the **name** of the Delhi user with the **latest** ~createdAt~ (use **findFirst**)
- ~pune~: the **names** of all users in Pune, ordered by id (use **findMany**)
- ~missing~: the result of ~findUnique~ for ~nobody@example.com~
`),
    starter: `const ravi = null;          // TODO: findUnique by email, then take .name
const newestInDelhi = null; // TODO: findFirst + orderBy createdAt desc
const pune = [];            // TODO: findMany + map to names
const missing = undefined;  // TODO: findUnique for nobody@example.com

return { ravi, newestInDelhi, pune, missing };
`,
    solution: `const ravi = (await prisma.user.findUnique({ where: { email: 'ravi@example.com' } })).name;

const newestInDelhi = (await prisma.user.findFirst({
  where: { city: 'Delhi' },
  orderBy: { createdAt: 'desc' },
}))?.name;

const pune = (await prisma.user.findMany({
  where: { city: 'Pune' },
  orderBy: { id: 'asc' },
  select: { name: true },
})).map((u) => u.name);

const missing = await prisma.user.findUnique({ where: { email: 'nobody@example.com' } });

return { ravi, newestInDelhi, pune, missing };
`,
    hint: md('~(await prisma.user.findUnique({ where: { email: \'ravi@example.com\' } })).name~. For "latest" use ~orderBy: { createdAt: \'desc\' }~. findUnique returns ~null~ when nothing matches.'),
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      const r = ctx.result;
      if (r.ravi !== 'Ravi') return `ravi should be 'Ravi', got ${show(r.ravi)}.`;
      if (r.newestInDelhi !== 'Zoya') return `newestInDelhi should be 'Zoya' (created after Ravi), got ${show(r.newestInDelhi)}. Did you order by createdAt desc?`;
      if (!same(r.pune, ['Asha', 'Kiran'])) return `pune should be ['Asha', 'Kiran'], got ${show(r.pune)}.`;
      if (!('missing' in r) || r.missing !== null) return `missing should be null (findUnique returns null when not found), got ${show(r.missing)}.`;
      if (!/findUnique/.test(ctx.code) || !/findFirst/.test(ctx.code)) return 'Use findUnique and findFirst as asked.';
    },
    success: 'Look at the SQL: findUnique and findFirst both end with LIMIT 1 — Prisma knows it needs only one row.',
  },

  // ---------------------------------------------------------------- CRUD: update / upsert / delete
  {
    id: 'prisma-update-delete',
    orm: 'prisma',
    group: G('CRUD'),
    title: 'update, upsert, delete, deleteMany',
    body: md(`
~~~js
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
~~~

Why ~{ increment: 1 }~ and not ~views: post.views + 1~? If two requests read ~300~ at the same time, both write ~301~ and one view is lost. ~increment~ becomes ~SET views = views + 1~ in **one** SQL statement — the database does it safely.

~deleteMany({})~ with an empty ~where~ deletes **every row**. Be careful.

**Soft delete**: many apps do not really delete. They set ~deletedAt~ and filter it out (with a Prisma Client extension or a middleware).
`),
    say: md(`"update and delete need a unique where and throw P2025 if the row is missing; updateMany and deleteMany take any filter and return a count. For counters I use atomic increment, which becomes SET views = views + 1, so there is no race condition. upsert is create-or-update on a unique field, which makes the operation idempotent."`),
    task: md(`
Do these four writes and return ~{ views, tagCount, deletedDrafts, deletedComment }~:

1. Add 1 view to post **2** with **increment**. ~views~ = the new value.
2. **upsert** the tag ~graphql~ **twice** (it must not fail or duplicate). ~tagCount~ = number of tags after.
3. **deleteMany** all unpublished posts. ~deletedDrafts~ = the count.
4. **delete** comment **7**. ~deletedComment~ = its ~text~.
`),
    starter: `// 1. TODO: increment views of post 2
const views = null;

// 2. TODO: upsert tag 'graphql' two times (a loop is fine)
const tagCount = await prisma.tag.count();

// 3. TODO: deleteMany unpublished posts
const deletedDrafts = 0;

// 4. TODO: delete comment 7
const deletedComment = null;

return { views, tagCount, deletedDrafts, deletedComment };
`,
    solution: `const post = await prisma.post.update({
  where: { id: 2 },
  data: { views: { increment: 1 } },
});
const views = post.views;

for (let i = 0; i < 2; i++) {
  await prisma.tag.upsert({
    where: { name: 'graphql' },
    update: {},
    create: { name: 'graphql' },
  });
}
const tagCount = await prisma.tag.count();

const { count: deletedDrafts } = await prisma.post.deleteMany({ where: { published: false } });

const comment = await prisma.comment.delete({ where: { id: 7 } });
const deletedComment = comment.text;

return { views, tagCount, deletedDrafts, deletedComment };
`,
    hint: md('~update({ where: { id: 2 }, data: { views: { increment: 1 } } })~ returns the updated post. ~deleteMany~ returns ~{ count }~. ~delete~ returns the deleted row.'),
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      const r = ctx.result;
      if (r.views !== 301) return `views should be 301 (300 + 1), got ${show(r.views)}.`;
      if (!/increment/.test(ctx.code)) return 'Use { increment: 1 } for the views (atomic update).';
      if (r.tagCount !== 7) return `tagCount should be 7 (6 + graphql once), got ${show(r.tagCount)}.`;
      if (!/upsert/.test(ctx.code)) return 'Use upsert for the tag.';
      if (r.deletedDrafts !== 2) return `deletedDrafts should be 2, got ${show(r.deletedDrafts)}.`;
      if (r.deletedComment !== 'More please!') return `deletedComment should be the text of comment 7 ('More please!'), got ${show(r.deletedComment)}.`;
    },
    success: 'Look at the SQL for the views: `SET views = (views + ?)` — one atomic statement. The second upsert found the tag and created nothing.',
  },

  // ---------------------------------------------------------------- filtering
  {
    id: 'prisma-filtering',
    orm: 'prisma',
    group: G('Queries'),
    title: 'Filtering: AND / OR / NOT, contains, in, some / every / none',
    body: md(`
~~~js
where: { city: 'Pune' }                                   // equals
where: { views: { gt: 100, lte: 300 } }                    // gt, gte, lt, lte
where: { city: { in: ['Pune', 'Delhi'] } }                 // in / notIn
where: { title: { contains: 'SQL' } }                      // contains, startsWith, endsWith
where: { title: { contains: 'sql', mode: 'insensitive' } } // Postgres/Mongo only (not SQLite/MySQL)
where: { bio: null }                                      // IS NULL
where: { NOT: { city: 'Delhi' } }
where: { OR: [{ city: 'Pune' }, { views: { gte: 250 } }] }
where: { AND: [{ published: true }, { views: { gt: 100 } }] } // same as two keys in one object
~~~

## Relation filters

For a **list** relation (~posts~, ~tags~):

| Filter | Meaning |
|---|---|
| ~posts: { some: {...} }~ | at least one post matches |
| ~posts: { every: {...} }~ | **all** posts match (true when the user has **no** posts!) |
| ~posts: { none: {...} }~ | no post matches. ~none: {}~ = has no posts at all |

For a **single** relation (~author~, ~profile~): ~author: { is: { city: 'Pune' } }~ or just ~author: { city: 'Pune' }~, and ~isNot~.

~~~js
// users who wrote at least one post tagged "sql"
prisma.user.findMany({ where: { posts: { some: { tags: { some: { name: 'sql' } } } } } });
~~~

Prisma turns relation filters into ~EXISTS (SELECT ...)~ / ~IN (SELECT ...)~ subqueries — look at the SQL panel.
`),
    say: md(`"Prisma's where is an object: several keys mean AND, and there are explicit AND, OR and NOT. For list relations I use some, every and none, which become subqueries. A classic trap: every is also true when the list is empty, so a user with no posts matches 'every post is published'."`),
    task: md(`
Return ~{ a, b, c, d, e }~. Each is an array, ordered by ~id~:

- ~a~: **titles** of posts whose title contains ~'NestJS'~ **OR** that have **250 or more** views
- ~b~: **names** of users whose city is **in** Pune or Mumbai
- ~c~: **names** of users with **some** post tagged ~'sql'~
- ~d~: **names** of users with **no** posts (~none~)
- ~e~: **names** of users whose posts are **every** one published (think about Zoya!)
`),
    starter: `const order = { orderBy: { id: 'asc' } };
const names = (rows) => rows.map((r) => r.name);

const a = (await prisma.post.findMany({
  where: { /* TODO: OR: [...] */ }, ...order,
})).map((p) => p.title);

const b = names(await prisma.user.findMany({ where: { /* TODO: city in [...] */ }, ...order }));
const c = []; // TODO: posts: { some: { tags: { some: ... } } }
const d = []; // TODO: posts: { none: {} }
const e = []; // TODO: posts: { every: ... }

return { a, b, c, d, e };
`,
    solution: `const order = { orderBy: { id: 'asc' } };
const names = (rows) => rows.map((r) => r.name);

const a = (await prisma.post.findMany({
  where: { OR: [{ title: { contains: 'NestJS' } }, { views: { gte: 250 } }] },
  ...order,
})).map((p) => p.title);

const b = names(await prisma.user.findMany({ where: { city: { in: ['Pune', 'Mumbai'] } }, ...order }));
const c = names(await prisma.user.findMany({
  where: { posts: { some: { tags: { some: { name: 'sql' } } } } }, ...order,
}));
const d = names(await prisma.user.findMany({ where: { posts: { none: {} } }, ...order }));
const e = names(await prisma.user.findMany({ where: { posts: { every: { published: true } } }, ...order }));

return { a, b, c, d, e };
`,
    hint: md('a: ~OR: [{ title: { contains: \'NestJS\' } }, { views: { gte: 250 } }]~. c: ~posts: { some: { tags: { some: { name: \'sql\' } } } }~. d: ~posts: { none: {} }~. e: ~posts: { every: { published: true } }~.'),
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      const r = ctx.result;
      const want = {
        a: ['SQL joins explained', 'NestJS tips'],
        b: ['Asha', 'Meera', 'Kiran'],
        c: ['Asha', 'Ravi'],
        d: ['Zoya'],
        e: ['Ravi', 'Kiran', 'Zoya'],
      };
      for (const k of Object.keys(want)) {
        if (!same(r[k], want[k])) {
          const extra = k === 'e' ? ' Remember: every is true for a user with no posts, so Zoya is in the list.' : '';
          return `${k} should be ${show(want[k])}, got ${show(r[k])}.${extra}`;
        }
      }
    },
    success: 'Correct. Note e: Zoya has no posts, so "every post is published" is (vacuously) true — a favourite interview trap.',
  },

  // ---------------------------------------------------------------- select vs include
  {
    id: 'prisma-select-include',
    orm: 'prisma',
    group: G('Queries'),
    title: 'select vs include (and over-fetching)',
    body: md(`
By default Prisma returns **all scalar fields** and **no relations**.

- ~include~ = all scalar fields **plus** these relations.
- ~select~ = **only** these fields (scalars and/or relations). Nothing else.
- You cannot use both at the **same level**. But you can nest: ~select: { author: { select: { name: true } } }~.
- ~_count~ gives the number of related rows without loading them.

~~~js
// include: every post column + the full author row  (over-fetching)
prisma.post.findMany({ include: { author: true } });

// select: just what the page needs
prisma.post.findMany({
  select: {
    title: true,
    author: { select: { name: true } },
    _count: { select: { comments: true } },
  },
});
~~~

**Over-fetching** = loading data you do not use. It costs database time, network, memory, and can **leak** fields (password hashes!). In an API, ~select~ is the safer default. (Prisma 6 also has ~omit: { password: true }~.)

Note: in Prisma 6, ~include~ of a relation sends **a second query** (~WHERE id IN (...)~), not a JOIN. The preview feature ~relationJoins~ (~relationLoadStrategy: 'join'~) makes it one JOIN query on Postgres/MySQL.
`),
    say: md(`"include returns all fields plus the relations I name; select returns only the fields I name, and I can nest select inside relations. I prefer select in APIs to avoid over-fetching and to avoid leaking fields like password hashes. _count gives relation counts without loading the rows."`),
    task: md(`
A home page needs, for every **published** post (ordered by ~id~): its ~title~, the **author's name**, and the **number of comments**. Nothing more.

Each item must look like:
~{ title: 'Intro to Prisma', author: { name: 'Asha' }, _count: { comments: 2 } }~
`),
    starter: `// This works, but it over-fetches: every post column and the whole author row.
// TODO: replace include with a select that returns ONLY title, author.name and _count.comments
return prisma.post.findMany({
  where: { published: true },
  orderBy: { id: 'asc' },
  include: { author: true },
});
`,
    solution: `return prisma.post.findMany({
  where: { published: true },
  orderBy: { id: 'asc' },
  select: {
    title: true,
    author: { select: { name: true } },
    _count: { select: { comments: true } },
  },
});
`,
    hint: md('~select: { title: true, author: { select: { name: true } }, _count: { select: { comments: true } } }~'),
    check(ctx) {
      const e = wantArray(ctx, 6); if (e) return e;
      const want = [['Intro to Prisma', 'Asha', 2], ['SQL joins explained', 'Asha', 1], ['Mongo vs Postgres', 'Ravi', 1], ['NestJS tips', 'Ravi', 1], ['React hooks', 'Meera', 2], ['Node streams', 'Kiran', 0]];
      for (let i = 0; i < 6; i++) {
        const p = ctx.result[i];
        const keys = Object.keys(p).sort().join(',');
        if (keys !== '_count,author,title') return `Each post should have only title, author and _count. Post ${i + 1} has: ${Object.keys(p).join(', ')}. That is over-fetching.`;
        if (Object.keys(p.author).join(',') !== 'name') return `author should be only { name }, got keys: ${Object.keys(p.author).join(', ')}.`;
        const [t, n, c] = want[i];
        if (p.title !== t || p.author.name !== n || p._count?.comments !== c) return `Item ${i + 1} should be ${show({ title: t, author: { name: n }, _count: { comments: c } })}, got ${show(p)}.`;
      }
      if (ctx.dataQueries.some((q) => /`content`/.test(q))) return 'The SQL still reads the content column. Use select, not include.';
    },
    success: 'Only the needed columns travel. Compare the SQL with the starter: no `content`, no `email`, no `balance`.',
  },

  // ---------------------------------------------------------------- pagination
  {
    id: 'prisma-pagination',
    orm: 'prisma',
    group: G('Queries'),
    title: 'Ordering and pagination: skip/take vs cursor',
    body: md(`
~~~js
// Offset pagination: page 3, 10 per page
prisma.post.findMany({ orderBy: { id: 'asc' }, skip: 20, take: 10 });

// Cursor pagination: 10 posts AFTER the post with id 42
prisma.post.findMany({
  orderBy: { id: 'asc' },
  cursor: { id: 42 },   // must be a unique field
  skip: 1,              // skip the cursor row itself
  take: 10,
});

// Sort by more than one field (always end with a unique field for a stable order)
orderBy: [{ views: 'desc' }, { id: 'asc' }]
~~~

| | Offset (~skip/take~) | Cursor |
|---|---|---|
| SQL | ~LIMIT 10 OFFSET 20~ | ~WHERE id > 42 LIMIT 10~ (roughly) |
| Jump to page 7 | yes | no (only next / previous) |
| Speed on deep pages | **slow**: the DB still reads and throws away the skipped rows | **fast**: uses the index |
| New rows while paging | rows can **repeat or be missed** | stable |
| Good for | admin tables with page numbers | infinite scroll, feeds, APIs |

~take: -10~ goes backwards from the cursor.
`),
    say: md(`"Offset pagination with skip and take is simple and lets users jump to any page, but deep pages are slow because the database still scans the skipped rows, and inserts can shift the pages. Cursor pagination says 'give me N rows after this unique id'; it uses the index, so it is fast and stable — I use it for feeds and infinite scroll. I always add a unique field at the end of orderBy so the order is stable."`),
    task: md(`
Published posts, sorted by **views (highest first)**, then ~id~. Page size **2**. Get **page 2** twice:

- ~offset~: with ~skip~ / ~take~
- ~cursor~: with a ~cursor~ — the last post on page 1 has **id 5**

Both must be arrays of **titles**, and they must be equal.
`),
    starter: `const base = {
  where: { published: true },
  orderBy: [{ views: 'desc' }, { id: 'asc' }],
  select: { id: true, title: true },
};

// TODO: this is page 1. Make it page 2 with skip.
const offset = (await prisma.post.findMany({ ...base, take: 2 })).map((p) => p.title);

// TODO: page 2 with cursor: { id: 5 } (and skip the cursor row)
const cursor = [];

return { offset, cursor };
`,
    solution: `const base = {
  where: { published: true },
  orderBy: [{ views: 'desc' }, { id: 'asc' }],
  select: { id: true, title: true },
};

const offset = (await prisma.post.findMany({ ...base, skip: 2, take: 2 })).map((p) => p.title);

const cursor = (await prisma.post.findMany({ ...base, cursor: { id: 5 }, skip: 1, take: 2 })).map((p) => p.title);

return { offset, cursor };
`,
    hint: md('Page 2 with offset: ~skip: 2, take: 2~. With cursor: ~cursor: { id: 5 }, skip: 1, take: 2~ (skip 1 = do not repeat the cursor row).'),
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      const want = ['React hooks', 'Intro to Prisma'];
      if (!same(ctx.result.offset, want)) return `offset should be ${show(want)} (views 150 and 120), got ${show(ctx.result.offset)}.`;
      if (!same(ctx.result.cursor, want)) return `cursor should be ${show(want)}, got ${show(ctx.result.cursor)}. Did you skip the cursor row (skip: 1)?`;
      if (!/cursor\s*:/.test(ctx.code)) return 'Use the cursor option for the second query.';
    },
    success: 'Same page, two ways. Look at the SQL of the cursor query: Prisma first reads the cursor row, then filters with WHERE views <= … — no OFFSET.',
  },

  // ---------------------------------------------------------------- aggregate
  {
    id: 'prisma-aggregate',
    orm: 'prisma',
    group: G('Queries'),
    title: 'aggregate, groupBy and _count',
    body: md(`
~~~js
// One row of totals
const s = await prisma.post.aggregate({
  where: { published: true },
  _sum: { views: true }, _avg: { views: true }, _max: { views: true }, _count: { _all: true },
});
// s = { _sum: { views: 910 }, _avg: { views: 151.6 }, _max: { views: 300 }, _count: { _all: 6 } }

// GROUP BY
const g = await prisma.post.groupBy({
  by: ['authorId'],
  where: { published: true },          // WHERE (before grouping)
  _sum: { views: true },
  _count: { _all: true },
  having: { views: { _sum: { gt: 100 } } }, // HAVING (after grouping)
  orderBy: { _sum: { views: 'desc' } },
});

// Count relations, per row
prisma.user.findMany({ select: { name: true, _count: { select: { posts: true } } } });

// Just count
prisma.post.count({ where: { published: true } });
~~~

~groupBy~ can only group by **scalar fields of the same model** (~authorId~, not ~author.name~). To show names, group by the id and then load the names with one ~findMany({ where: { id: { in: ids } } })~ — or write ~$queryRaw~ with a JOIN.
`),
    say: md(`"For totals I use aggregate with _sum, _avg, _min, _max and _count. For GROUP BY I use groupBy with by, where, having and orderBy. groupBy works on the model's own columns, so to show related names I group by the foreign key and load the names in a second query, or use raw SQL. To count relations per row I use _count inside select."`),
    task: md(`
Return ~{ totalViews, publishedCount, perAuthor, comments }~:

- ~totalViews~, ~publishedCount~: sum of views and count of **published** posts (one ~aggregate~)
- ~perAuthor~: for published posts, ~groupBy~ ~authorId~, highest total views first, as ~[{ authorId, posts, views }]~
- ~comments~: an object ~{ Asha: 1, Ravi: 2, ... }~ — how many comments **each user wrote** (use ~_count~)
`),
    starter: `// TODO: prisma.post.aggregate(...)
const totalViews = 0;
const publishedCount = 0;

// TODO: prisma.post.groupBy(...)
const groups = [];
const perAuthor = groups.map((g) => ({ authorId: g.authorId, posts: g._count._all, views: g._sum.views }));

// TODO: users with _count of comments
const comments = {};

return { totalViews, publishedCount, perAuthor, comments };
`,
    solution: `const agg = await prisma.post.aggregate({
  where: { published: true },
  _sum: { views: true },
  _count: { _all: true },
});
const totalViews = agg._sum.views;
const publishedCount = agg._count._all;

const groups = await prisma.post.groupBy({
  by: ['authorId'],
  where: { published: true },
  _sum: { views: true },
  _count: { _all: true },
  orderBy: { _sum: { views: 'desc' } },
});
const perAuthor = groups.map((g) => ({ authorId: g.authorId, posts: g._count._all, views: g._sum.views }));

const users = await prisma.user.findMany({
  select: { name: true, _count: { select: { comments: true } } },
});
const comments = Object.fromEntries(users.map((u) => [u.name, u._count.comments]));

return { totalViews, publishedCount, perAuthor, comments };
`,
    hint: md('~aggregate({ where: { published: true }, _sum: { views: true }, _count: { _all: true } })~. groupBy needs ~orderBy: { _sum: { views: \'desc\' } }~. Comments: ~select: { name: true, _count: { select: { comments: true } } }~.'),
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      const r = ctx.result;
      if (r.totalViews !== 910) return `totalViews should be 910 (published posts only), got ${show(r.totalViews)}.`;
      if (r.publishedCount !== 6) return `publishedCount should be 6, got ${show(r.publishedCount)}.`;
      const want = [{ authorId: 1, posts: 2, views: 420 }, { authorId: 2, posts: 2, views: 280 }, { authorId: 3, posts: 1, views: 150 }, { authorId: 4, posts: 1, views: 60 }];
      if (!same(r.perAuthor, want)) return `perAuthor should be ${show(want)}, got ${show(r.perAuthor)}.`;
      const wantC = { Asha: 1, Ravi: 2, Meera: 2, Kiran: 2, Zoya: 0 };
      for (const [k, v] of Object.entries(wantC)) if (r.comments?.[k] !== v) return `comments.${k} should be ${v}, got ${show(r.comments?.[k])}.`;
      if (!/groupBy/.test(ctx.code) || !/aggregate/.test(ctx.code)) return 'Use aggregate and groupBy.';
    },
    success: 'Look at the SQL: aggregate → SUM/COUNT, groupBy → GROUP BY … ORDER BY SUM(views) DESC, _count → a COUNT subquery.',
  },

  // ---------------------------------------------------------------- N+1
  {
    id: 'prisma-n-plus-1',
    orm: 'prisma',
    group: G('Performance'),
    title: 'The N+1 problem (count the queries!)',
    body: md(`
**N+1** = you run **1** query to get a list, then **1 more query for each item** (N items → N more queries).

~~~js
const posts = await prisma.post.findMany();               // 1 query
for (const p of posts) {
  p.author = await prisma.user.findUnique({ where: { id: p.authorId } }); // + N queries
}
~~~

With 8 posts that is 9 queries. With 1,000 posts, 1,001 round trips to the database. Each round trip costs network time, so the page gets slow, and it gets worse as data grows. It is easy to miss: the code looks clean.

## Fixes

1. **include / select the relation** — Prisma loads all authors with **one** extra query: ~SELECT ... FROM User WHERE id IN (1,2,3,4)~. Total: **2** queries for any N.
2. **Manual batching** — collect the ids, one ~findMany({ where: { id: { in: ids } } })~, join in JS with a ~Map~.
3. **JOIN** — ~relationLoadStrategy: 'join'~ (Prisma preview) or ~$queryRaw~: **1** query.
4. In **GraphQL** resolvers: use a **DataLoader**. Prisma's ~findUnique~ is batched automatically when the calls happen in the same tick.

How to **find** N+1: turn on query logging (~log: ['query']~), use APM tools, or look for ~await~ inside a loop.
`),
    say: md(`"N+1 is when I load a list with one query and then run one more query per item, for example the author of each post. It looks fine in code but means hundreds of round trips. In Prisma I fix it with include or select on the relation, which loads all related rows with one WHERE id IN query, or I batch the ids myself with findMany and in. In GraphQL I use DataLoader. I find it by logging queries."`),
    task: md(`
The starter returns the **right data**, but it sends **9** SQL queries. Run it and look at the SQL panel.

Rewrite it so it returns the **same result** with **at most 2** queries.
Result: ~[{ title, author }]~ for all 8 posts, ordered by ~id~, where ~author~ is the author's **name**.
`),
    starter: `// N+1: 1 query for the posts + 1 query per post for the author
const posts = await prisma.post.findMany({ orderBy: { id: 'asc' } });
const result = [];
for (const p of posts) {
  const author = await prisma.user.findUnique({ where: { id: p.authorId } });
  result.push({ title: p.title, author: author.name });
}
return result;
// TODO: get the authors together with the posts (include / select)
`,
    solution: `const posts = await prisma.post.findMany({
  orderBy: { id: 'asc' },
  select: { title: true, author: { select: { name: true } } },
});
return posts.map((p) => ({ title: p.title, author: p.author.name }));
`,
    hint: md('One call: ~findMany({ orderBy: { id: \'asc\' }, select: { title: true, author: { select: { name: true } } } })~, then map ~p.author.name~.'),
    check(ctx) {
      const e = wantArray(ctx, 8); if (e) return e;
      const want = ['Asha', 'Asha', 'Asha', 'Ravi', 'Ravi', 'Meera', 'Meera', 'Kiran'];
      if (!same(pick(ctx.result, 'author'), want)) return `Authors should be ${show(want)}, got ${show(pick(ctx.result, 'author'))}.`;
      if (ctx.result[0].title !== 'Intro to Prisma') return 'Order the posts by id.';
      const n = ctx.dataQueries.length;
      if (n > 2) return `The data is right, but your code sent ${n} SQL queries. That is the N+1 problem. Load the authors WITH the posts (include/select) — 2 queries at most.`;
    },
    success: '2 queries instead of 9 — and still 2 with 10,000 posts. Look at the second query: WHERE id IN (?,?,?,?).',
  },

  // ---------------------------------------------------------------- transactions
  {
    id: 'prisma-transactions',
    orm: 'prisma',
    group: G('Transactions & raw SQL'),
    title: 'Transactions: $transaction([...]) vs $transaction(async tx => …)',
    body: md(`
A **transaction** = a group of writes that is **all or nothing** (ACID: Atomic, Consistent, Isolated, Durable).

## 1. Sequential (array) — independent operations

~~~js
const [post, count] = await prisma.$transaction([
  prisma.post.create({ data: { title: 'A', authorId: 1 } }),
  prisma.post.count(),
]);
~~~

The operations run in order, in one transaction. But you **cannot use the result of one in the next** and you cannot add ~if~ logic.

## 2. Interactive — logic inside the transaction

~~~js
await prisma.$transaction(async (tx) => {
  const from = await tx.user.update({ where: { id: 1 }, data: { balance: { decrement: 100 } } });
  if (from.balance < 0) throw new Error('Not enough money');   // throw => ROLLBACK
  await tx.user.update({ where: { id: 2 }, data: { balance: { increment: 100 } } });
}, { timeout: 5000, isolationLevel: 'Serializable' });            // options
~~~

- Use **~tx~**, not ~prisma~, inside the callback. Using ~prisma~ runs **outside** the transaction.
- **Throw** = rollback. Return = commit.
- Keep it **short**: it holds a database connection and locks. No HTTP calls inside. Default timeout 5 s.
- Nested writes (~create~ with ~posts: { create }~) are already transactional.

## Other ideas to know

- **Optimistic concurrency**: add a ~version Int~ field; ~update({ where: { id, version }, data: { ..., version: { increment: 1 } } })~ fails if someone else changed it first.
- **Isolation levels**: ReadUncommitted, ReadCommitted (Postgres default), RepeatableRead, Serializable.
`),
    say: md(`"Prisma has two kinds of transactions. The array form runs independent operations together. The interactive form, $transaction(async tx => …), lets me read, check and write; if I throw, Prisma rolls back. Inside I must use tx, keep it short because it holds a connection, and I can set the timeout and isolation level. For a balance transfer I decrement, check the balance, and throw if it is negative."`),
    task: md(`
Write ~transfer(fromId, toId, amount)~ with an **interactive transaction**. If the sender's balance goes **below 0**, throw ~new Error('Not enough money')~ so nothing is saved.

The starter calls it twice: Asha → Ravi 100 (should work) and Kiran → Zoya 500 (Kiran has only 100: must fail and change **nothing**).

The return value must be ~['ok', 'failed: Not enough money']~. Balances after: Asha 400, Ravi 400, Kiran 100, Zoya 0.
`),
    starter: `async function transfer(fromId, toId, amount) {
  // TODO: wrap in prisma.$transaction(async (tx) => { ... }) and use tx
  // TODO: after the decrement, throw new Error('Not enough money') if balance < 0
  await prisma.user.update({ where: { id: fromId }, data: { balance: { decrement: amount } } });
  await prisma.user.update({ where: { id: toId }, data: { balance: { increment: amount } } });
}

const results = [];
for (const [from, to, amount] of [[1, 2, 100], [4, 5, 500]]) {
  try {
    await transfer(from, to, amount);
    results.push('ok');
  } catch (e) {
    results.push('failed: ' + e.message);
  }
}
return results;
`,
    solution: `async function transfer(fromId, toId, amount) {
  return prisma.$transaction(async (tx) => {
    const from = await tx.user.update({
      where: { id: fromId },
      data: { balance: { decrement: amount } },
    });
    if (from.balance < 0) throw new Error('Not enough money');
    await tx.user.update({ where: { id: toId }, data: { balance: { increment: amount } } });
  });
}

const results = [];
for (const [from, to, amount] of [[1, 2, 100], [4, 5, 500]]) {
  try {
    await transfer(from, to, amount);
    results.push('ok');
  } catch (e) {
    results.push('failed: ' + e.message);
  }
}
return results;
`,
    hint: md('~return prisma.$transaction(async (tx) => { const from = await tx.user.update(...decrement...); if (from.balance < 0) throw new Error(\'Not enough money\'); await tx.user.update(...increment...); })~'),
    after: async ({ prisma }) => Object.fromEntries((await prisma.user.findMany({ orderBy: { id: 'asc' } })).map((u) => [u.name, u.balance])),
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      const bal = ctx.after || {};
      if (bal.Kiran < 0) return `Kiran now has ${bal.Kiran}. Money went negative: you need the check and a throw.`;
      if (!same(ctx.result, ['ok', 'failed: Not enough money'])) return `The result should be ['ok', 'failed: Not enough money'], got ${show(ctx.result)}.`;
      if (bal.Zoya !== 0 || bal.Kiran !== 100) return `After the failed transfer Kiran must still have 100 and Zoya 0, but Kiran=${bal.Kiran}, Zoya=${bal.Zoya}. The decrement was saved before the error — wrap both updates in prisma.$transaction(async (tx) => …) and use tx.`;
      if (bal.Asha !== 400 || bal.Ravi !== 400) return `Asha should have 400 and Ravi 400, got Asha=${bal.Asha}, Ravi=${bal.Ravi}.`;
      if (!ctx.queries.some((q) => /ROLLBACK/i.test(q))) return 'No ROLLBACK in the SQL log. Throw inside the transaction callback.';
    },
    success: 'Look at the SQL log: the first transfer ends with COMMIT, the second with ROLLBACK. Kiran keeps 100.',
  },

  // ---------------------------------------------------------------- raw SQL + injection
  {
    id: 'prisma-raw-sql',
    orm: 'prisma',
    group: G('Transactions & raw SQL'),
    title: '$queryRaw and SQL injection ($queryRawUnsafe)',
    body: md(`
Sometimes the ORM is not enough (complex reports, window functions, CTEs, database features). Prisma has an escape hatch:

~~~js
// SELECT -> rows
const rows = await prisma.$queryRaw\`SELECT * FROM User WHERE city = \${city}\`;
// INSERT / UPDATE / DELETE -> number of rows changed
const n = await prisma.$executeRaw\`UPDATE Post SET views = 0 WHERE authorId = \${id}\`;
~~~

These are **tagged templates**. Prisma does **not** paste ~\${city}~ into the string. It sends ~WHERE city = ?~ and the value **separately** (a prepared statement). The database never reads the value as SQL. So it is **safe**.

## The dangerous one

~~~js
// DON'T: string concatenation
prisma.$queryRawUnsafe(\`SELECT * FROM User WHERE city = '\${city}'\`);
~~~

If a user sends ~city = "Pune' OR '1'='1"~, the SQL becomes:

~~~sql
SELECT * FROM User WHERE city = 'Pune' OR '1'='1'   -- always true: returns EVERY user
~~~

That is **SQL injection**. An attacker can read other users' data or even ~DROP TABLE~. ~$queryRawUnsafe~ is only OK with **positional parameters**: ~$queryRawUnsafe('... WHERE city = $1', city)~ — and **never** for table or column names from users (use a whitelist).

## Building dynamic SQL safely

~~~js
import { Prisma } from '@prisma/client';
const ids = [1, 2, 3];
await prisma.$queryRaw\`SELECT * FROM Post WHERE id IN (\${Prisma.join(ids)})\`;
const filter = onlyPublished ? Prisma.sql\`AND published = 1\` : Prisma.empty;
~~~

Other tips: ~COUNT(*)~ comes back as **BigInt** in raw queries. Prisma 5.19+ also has **TypedSQL** (~.sql~ files → typed functions).
`),
    say: md(`"For raw SQL in Prisma I use $queryRaw and $executeRaw as tagged templates; the interpolated values become bound parameters, so they are safe from SQL injection. $queryRawUnsafe takes a plain string, so if I concatenate user input an attacker can change the query, like ' OR '1'='1. I use Prisma.sql and Prisma.join to build dynamic queries safely, and I never take table or column names from user input."`),
    task: md(`
~findByCity(city)~ uses ~$queryRawUnsafe~ with string concatenation. Run it: the "hacker" input returns **every** user.

Fix ~findByCity~ with a **safe** ~$queryRaw~ tagged template. Then:
- ~normal~ (city ~Pune~) = ~['Asha', 'Kiran']~
- ~hacked~ (the evil input) = ~[]~ (no city has that strange name)
`),
    starter: `async function findByCity(city) {
  // DANGER: the user's input becomes part of the SQL text
  // TODO: use a tagged template: prisma.$queryRaw\`... WHERE city = \${city} ...\`
  const rows = await prisma.$queryRawUnsafe(
    "SELECT name FROM User WHERE city = '" + city + "' ORDER BY id"
  );
  return rows.map((r) => r.name);
}

const normal = await findByCity('Pune');
const hacked = await findByCity("Pune' OR '1'='1");
return { normal, hacked };
`,
    solution: `async function findByCity(city) {
  const rows = await prisma.$queryRaw\`SELECT name FROM User WHERE city = \${city} ORDER BY id\`;
  return rows.map((r) => r.name);
}

const normal = await findByCity('Pune');
const hacked = await findByCity("Pune' OR '1'='1");
return { normal, hacked };
`,
    hint: 'Replace the whole `$queryRawUnsafe(...)` call with: `` prisma.$queryRaw`SELECT name FROM User WHERE city = ${city} ORDER BY id` `` — backticks, and no quotes around `${city}`.',
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      if (!same(ctx.result.normal, ['Asha', 'Kiran'])) return `normal should be ['Asha', 'Kiran'], got ${show(ctx.result.normal)}.`;
      if (Array.isArray(ctx.result.hacked) && ctx.result.hacked.length > 0) return `SQL injection worked: the evil input returned ${ctx.result.hacked.length} users. Use the $queryRaw tagged template so the value is sent as a parameter.`;
      if (!same(ctx.result.hacked, [])) return `hacked should be [], got ${show(ctx.result.hacked)}.`;
    },
    success: "Safe. In the SQL panel the query has `city = ?` and the evil string is only a parameter value — it can't change the SQL.",
  },

  // ---------------------------------------------------------------- NestJS (read-only)
  {
    id: 'prisma-nestjs',
    orm: 'prisma',
    readOnly: true,
    group: G('Transactions & raw SQL'),
    title: 'Prisma in NestJS: PrismaService (read-only)',
    body: md(`
In NestJS you make **one** PrismaClient for the whole app and share it through dependency injection.

~~~ts
// prisma/prisma.service.ts
import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() { await this.$connect(); }      // connect at startup (fail fast)
  async onModuleDestroy() { await this.$disconnect(); }
}

// prisma/prisma.module.ts
@Global()                                               // available everywhere, no re-import
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}

// users/users.service.ts
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findOne(id: number) {
    return this.prisma.user.findUniqueOrThrow({ where: { id }, select: { id: true, name: true, email: true } });
  }
}
~~~

## Why one instance?

Each PrismaClient has its own **connection pool** (default size: ~num_cpus * 2 + 1~). Many clients = too many DB connections. In **serverless** (Lambda), create the client **outside** the handler and use a pooler (PgBouncer, Prisma Accelerate) and ~connection_limit=1~.

## Map Prisma errors to HTTP errors

~~~ts
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(e: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse();
    const map = { P2002: 409, P2025: 404, P2003: 400 };   // unique, not found, FK
    res.status(map[e.code] ?? 500).json({ code: e.code, message: e.message.split('\\n').pop() });
  }
}
~~~

## Transactions across services

Pass the ~tx~ client down: ~this.prisma.$transaction(async (tx) => { await this.orders.create(tx, dto); await this.stock.reserve(tx, dto); })~. (Libraries like ~@nestjs-cls/transactional~ do this for you.)

## Testing

Mock ~PrismaService~ (for example with ~jest-mock-extended~ ~mockDeep<PrismaClient>()~) for unit tests; use a real test database (Docker / Testcontainers) for e2e tests.

## Demo

The demo runs the "duplicate email" case and maps Prisma error ~P2002~ to an HTTP 409, like the filter above.
`),
    say: md(`"In NestJS I create a PrismaService that extends PrismaClient and connects in onModuleInit, put it in a global PrismaModule, and inject it into services. One instance means one connection pool. I map Prisma error codes to HTTP errors in an exception filter: P2002 to 409 Conflict, P2025 to 404. For transactions across services I pass the tx client down."`),
    task: md('Nothing to solve. **Run** the demo to see a real ~P2002~ error turned into a 409 response, then **Mark as done**.'),
    starter: `// Simulate a NestJS service method + exception filter
async function createUser(dto) {
  try {
    return await prisma.user.create({ data: dto, select: { id: true, email: true } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      const status = { P2002: 409, P2025: 404, P2003: 400 }[e.code] ?? 500;
      return { status, code: e.code, target: e.meta?.target, message: 'Email already used' };
    }
    throw e;
  }
}

const ok = await createUser({ email: 'new@example.com', name: 'New', city: 'Goa' });
const duplicate = await createUser({ email: 'asha@example.com', name: 'Asha 2', city: 'Pune' });
return { ok, duplicate };
`,
    hint: '',
  },
];
