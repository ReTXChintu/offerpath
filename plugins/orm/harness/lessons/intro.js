// "Start here": what an ORM is. In lesson text, ~ becomes a backtick.
import { basics, show, same } from './helpers.js';

const md = (s) => s.replace(/~/g, '`');

export default [
  {
    id: 'intro-what-is-orm',
    orm: 'prisma',
    group: 'Start here',
    title: 'What is an ORM? ORM vs query builder vs raw SQL vs ODM',
    body: md(`
Your database speaks **SQL** and stores **rows**. Your app speaks **JavaScript** and uses **objects**. Something must translate between them.

## Three ways to talk to a SQL database

| Way | Example | You write | Good | Bad |
|---|---|---|---|---|
| **Raw SQL** (driver: ~pg~, ~mysql2~, ~better-sqlite3~) | ~SELECT name FROM users WHERE city = $1~ | SQL strings | Full control, fastest, every feature | No types, easy to make SQL injection bugs, you map rows by hand |
| **Query builder** (Knex, Kysely, Drizzle core) | ~db.select().from(users).where(eq(users.city, 'Pune'))~ | SQL, but as functions | Types, safe parameters, still "thinks in SQL" | You still design joins yourself |
| **ORM** (Prisma, TypeORM, Sequelize, MikroORM) | ~prisma.user.findMany({ where: { city: 'Pune' } })~ | Objects and relations | Fast to write, relations, migrations, type safety | Hides the SQL: easy to write slow queries (N+1), harder for complex reports |

**ORM** = Object-Relational Mapper. It maps **tables to classes/models**, **rows to objects**, and **foreign keys to relations** (~user.posts~).

An **ODM** (Object-Document Mapper) does the same for a **document** database. **Mongoose** is the ODM for MongoDB: it maps **collections to models** and **documents to objects**, and adds schemas and validation (MongoDB itself has no fixed schema).

## What an ORM usually gives you

1. **Schema / models** – one place that describes your tables.
2. **Migrations** – versioned SQL files that change the database step by step.
3. **CRUD API** – create, find, update, delete without writing SQL.
4. **Relations** – load a user *with* their posts.
5. **Transactions** – all-or-nothing groups of writes.
6. **An escape hatch** – raw SQL when the ORM is not enough.

## How this playground works

- The editor holds the **body of an async function**. Use ~await~ and **return** a value.
- Every run gets a **fresh copy** of the seeded database. You cannot break anything.
- The right panel shows the **returned value** and **every SQL query** the ORM sent. Watch the query count — that is how you find slow code.
- **Check** runs hidden tests. **Hint** and **Show solution** help if you are stuck. Ctrl+Enter = Run.

## The data (same for every ORM)

- **User** (5): Asha (ADMIN, Pune), Ravi (Delhi), Meera (Mumbai), Kiran (Pune), Zoya (Delhi). Each has a ~balance~.
- **Profile** (1-1): Asha, Ravi, Meera have one.
- **Post** (1-n): 8 posts. 2 are drafts (~published: false~). Each has ~views~.
- **Tag** (n-m): prisma, sql, mongodb, nestjs, react, node.
- **Comment**: 7 comments, each on a post, by a user.
`),
    say: md(`"An ORM maps database tables to objects in my code. It gives me a typed API for CRUD, relations, migrations and transactions, so I write less SQL and make fewer mistakes. The cost is that it hides the SQL, so I always check the generated queries — for example to avoid the N+1 problem — and I use raw SQL for complex reports. A query builder like Knex or Drizzle is closer to SQL. An ODM like Mongoose is the same idea for MongoDB documents."`),
    task: md(`
Get the **names of users who live in Pune**, sorted by name — **two ways**:

1. ~withOrm~: with the ORM: ~prisma.user.findMany(...)~
2. ~withSql~: with raw SQL: ~prisma.$queryRaw~ (the table is called ~User~)

Both must be an array of names, like ~['Asha', 'Kiran']~. Then compare the two SQL queries in the panel.
`),
    starter: `// 1. The ORM way
const users = await prisma.user.findMany({
  // TODO: where city is 'Pune', select only name, order by name
});
const withOrm = []; // TODO: turn users into an array of names

// 2. The raw SQL way (a tagged template: values become safe parameters)
const city = 'Pune';
const rows = []; // TODO: await prisma.$queryRaw\`SELECT name FROM User WHERE city = \${city} ORDER BY name\`
const withSql = rows.map((r) => r.name);

return { withOrm, withSql };
`,
    solution: `const users = await prisma.user.findMany({
  where: { city: 'Pune' },
  select: { name: true },
  orderBy: { name: 'asc' },
});
const withOrm = users.map((u) => u.name);

const city = 'Pune';
const rows = await prisma.$queryRaw\`SELECT name FROM User WHERE city = \${city} ORDER BY name\`;
const withSql = rows.map((r) => r.name);

return { withOrm, withSql };
`,
    hint: md('~findMany({ where: { city: \'Pune\' }, select: { name: true }, orderBy: { name: \'asc\' } })~ then ~.map((u) => u.name)~. For SQL, remove the ~[]~ and use the commented ~$queryRaw~ line.'),
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      const want = ['Asha', 'Kiran'];
      if (!same(ctx.result.withOrm, want)) return `withOrm should be ${show(want)}, got ${show(ctx.result.withOrm)}.`;
      if (!same(ctx.result.withSql, want)) return `withSql should be ${show(want)}, got ${show(ctx.result.withSql)}.`;
      if (!/findMany/.test(ctx.code) || !/\$queryRaw/.test(ctx.code)) return 'Use both findMany and $queryRaw.';
    },
    success: 'Both ways give the same names. Look at the SQL panel: the ORM wrote a longer query with every column name quoted; your raw query is exactly what you typed.',
  },
];
