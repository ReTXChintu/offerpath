// Comparison lesson + the final mixed interview round. ~ becomes a backtick in text.
import { basics, wantArray, show, same, pick } from './helpers.js';

const md = (s) => s.replace(/~/g, '`');
const F = 'Final interview round';

export default [
  {
    id: 'compare-orms',
    orm: 'prisma',
    readOnly: true,
    group: 'Compare',
    title: 'Prisma vs Drizzle vs TypeORM vs Sequelize vs Mongoose',
    body: md(`
## The table

| | **Prisma** | **Drizzle** | **TypeORM** | **Sequelize** | **Mongoose** |
|---|---|---|---|---|---|
| Kind | ORM, own schema language | TS query builder + light ORM | Classic ORM (Data Mapper + Active Record) | Classic ORM (Active Record) | ODM for MongoDB |
| Schema | ~schema.prisma~ (+ ~generate~) | TS code (~pgTable~) | classes + decorators | ~define()~ / ~Model.init()~ | ~new Schema({...})~ |
| Type safety | **Excellent** (generated, even for ~select~ shapes) | **Excellent** (inferred from TS schema) | Medium (entities typed, query builder strings are not) | Weak (needs extra typing work) | Medium (~InferSchemaType~) |
| Migrations | ~migrate dev~ / ~deploy~, SQL files | ~drizzle-kit generate~ / ~migrate~ / ~push~ | ~migration:generate~ / ~run~ (and ~synchronize~ — dev only) | ~sequelize-cli~ migrations, written by hand | None needed (schemaless); write scripts for data changes |
| Raw SQL escape hatch | ~$queryRaw~, ~$executeRaw~, TypedSQL | ~sql~ tagged template, everywhere | ~query()~, QueryBuilder | ~sequelize.query()~ | ~aggregate()~, native driver |
| Relations loading | ~include~ / ~select~ (separate queries, or ~join~ strategy) | joins, or ~db.query~ ~with~ (one SQL query) | ~relations~, QueryBuilder joins, eager / lazy | ~include~ (JOINs) | ~populate()~ (extra query) or ~$lookup~ |
| Performance | Good; Rust engine removed in Prisma 7 (TS client) | Very good, thin layer, serverless/edge friendly | Good; easy to make N+1 with lazy relations | OK | Good; ~lean()~ for reads |
| Learning curve | **Easy** | Easy if you know SQL | Medium–hard (many ways to do one thing) | Medium | Easy |
| NestJS fit | Very good (~PrismaService~) | Good (custom provider) | **Official** ~@nestjs/typeorm~ | ~@nestjs/sequelize~ | **Official** ~@nestjs/mongoose~ |
| Databases | Postgres, MySQL, SQLite, SQL Server, Mongo, CockroachDB | Postgres, MySQL, SQLite (+ serverless drivers) | Many SQL + Mongo (limited) | Postgres, MySQL, SQLite, MSSQL | MongoDB only |

## When would you pick which?

- **Prisma** — a new TypeScript backend where team speed and type safety matter most. Great DX, great docs, clear migrations. Less good for very complex SQL (use ~$queryRaw~).
- **Drizzle** — you like SQL and want zero magic, small bundles, serverless / edge (Cloudflare Workers, Vercel). One call = one query.
- **TypeORM** — an existing NestJS / enterprise codebase, or a team coming from Java Hibernate / C# Entity Framework (decorators, repositories, unit of work).
- **Sequelize** — older Node.js (JavaScript) projects; you meet it in legacy code more than you choose it today.
- **Mongoose** — MongoDB with a schema, validation, middleware and ~populate~. Prisma can also talk to Mongo, but Mongoose is the standard.
- **Raw SQL / Kysely / Knex** — heavy reporting, analytics, or when you need every database feature.

## A good interview answer shape

1. Name the trade-off (productivity and safety vs control and performance).
2. Say what you used and **one real problem** you solved (for example an N+1 you found in the query log).
3. Say you always check the SQL the ORM sends, and you use raw SQL when it is the better tool.

## Demo

The demo runs the **same question** ("published posts with more than 100 views, with the author's name") in Prisma. Compare it in your head with the Drizzle, TypeORM, Sequelize and Mongoose versions you wrote in the lessons.
`),
    say: md(`"I pick the tool for the project. For a new TypeScript API I like Prisma for its type safety, migrations and developer experience. If I want SQL-like control or I deploy to serverless or edge, Drizzle. In an existing NestJS enterprise codebase, TypeORM is common and officially supported. Sequelize I mostly meet in older JavaScript projects. For MongoDB I use Mongoose. With any ORM I watch the generated SQL and drop to raw SQL for complex reports."`),
    task: md('Nothing to solve. **Run** the demo, read the table, then **Mark as done**.'),
    starter: `return prisma.post.findMany({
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
`,
    hint: '',
  },

  // ---------------------------------------------------------------- final round
  {
    id: 'final-1-prisma-top-tags',
    orm: 'prisma',
    group: F,
    title: '1 · Prisma: the two most used tags',
    body: md(`
**Interviewer:** "Show me the two tags used on the most posts, with the number of posts. One query for the tags, please — no loops."

Remember: you can **order by a relation count**: ~orderBy: { posts: { _count: 'desc' } }~.
`),
    task: md('Return ~[{ name, posts }]~ for the **top 2** tags by number of posts, highest first.'),
    starter: `const tags = await prisma.tag.findMany({
  // TODO: order by the number of posts (desc), take 2, select name + _count of posts
  orderBy: { name: 'asc' },
  take: 2,
});
return tags.map((t) => ({ name: t.name, posts: t._count?.posts }));
`,
    solution: `const tags = await prisma.tag.findMany({
  orderBy: { posts: { _count: 'desc' } },
  take: 2,
  select: { name: true, _count: { select: { posts: true } } },
});
return tags.map((t) => ({ name: t.name, posts: t._count.posts }));
`,
    hint: md('~orderBy: { posts: { _count: \'desc\' } }~ and ~select: { name: true, _count: { select: { posts: true } } }~.'),
    check(ctx) {
      const e = wantArray(ctx, 2); if (e) return e;
      const want = [{ name: 'sql', posts: 4 }, { name: 'node', posts: 3 }];
      if (!same(ctx.result, want)) return `Expected ${show(want)}, got ${show(ctx.result)}.`;
      if (ctx.dataQueries.length > 1) return `Use one query (you sent ${ctx.dataQueries.length}).`;
    },
    success: 'One query with a COUNT subquery in ORDER BY. Good.',
  },
  {
    id: 'final-2-prisma-cascade',
    orm: 'prisma',
    group: F,
    title: '2 · Prisma: delete a user — what happens to the posts?',
    body: md(`
**Interviewer:** "A user deletes their account. What happens to their profile, posts and comments? Show me."

Our schema has ~onDelete: Cascade~ on every relation to ~User~ and ~Post~. So the **database** deletes the children for you.

| ~onDelete~ | What happens to the children |
|---|---|
| ~Cascade~ | deleted too |
| ~Restrict~ / ~NoAction~ | the delete **fails** (P2003) while children exist |
| ~SetNull~ | FK set to null (the FK must be optional) |
| ~SetDefault~ | FK set to its default |

Without a cascade, you must delete the children first, **in a transaction**. Many real apps use **soft delete** (~deletedAt~) instead, to keep history.
`),
    task: md(`
Delete **Ravi** (~ravi@example.com~) with **one** ~delete~ call. Then return the counts ~{ profiles, posts, comments }~ that are left.

(Ravi has 1 profile, 2 posts, wrote 2 comments, and his posts have 2 comments from others.)
`),
    starter: `// TODO: delete Ravi with ONE prisma.user.delete call (the database cascades the rest)

const [profiles, posts, comments] = await prisma.$transaction([
  prisma.profile.count(),
  prisma.post.count(),
  prisma.comment.count(),
]);
return { profiles, posts, comments };
`,
    solution: `await prisma.user.delete({ where: { email: 'ravi@example.com' } });

const [profiles, posts, comments] = await prisma.$transaction([
  prisma.profile.count(),
  prisma.post.count(),
  prisma.comment.count(),
]);
return { profiles, posts, comments };
`,
    hint: md('~await prisma.user.delete({ where: { email: \'ravi@example.com\' } })~ — email is unique, so it works in ~delete~.'),
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      const want = { profiles: 2, posts: 6, comments: 3 };
      if (!same(ctx.result, want)) return `Expected ${show(want)}, got ${show(ctx.result)}.`;
      if ((ctx.code.match(/\.delete(Many)?\(/g) || []).length !== 1) return 'Use exactly one delete call — let onDelete: Cascade do the rest.';
    },
    success: 'Comments 1, 4, 5 and 6 are gone: the two Ravi wrote, and the two on his posts. The database did it, not your code.',
  },
  {
    id: 'final-3-drizzle-groupby',
    orm: 'drizzle',
    group: F,
    title: '3 · Drizzle: GROUP BY with HAVING',
    body: md(`
**Interviewer:** "In Drizzle, give me every city with **at least 2 users**, with the number of users and their total balance."

~~~js
db.select({ city: users.city, users: count(), balance: sum(users.balance).mapWith(Number) })
  .from(users)
  .groupBy(users.city)
  .having(({ users }) => gte(users, 2))  // or: .having(gte(count(), 2))
~~~

Note: ~sum()~ returns a **string** by default (big numbers can overflow JS numbers). ~.mapWith(Number)~ converts it.
`),
    task: md('Return ~[{ city, users, balance }]~ for cities with at least 2 users, ordered by city. Numbers must be numbers.'),
    starter: `// TODO: add groupBy(users.city), having (count >= 2) and orderBy city
return db
  .select({ city: users.city, users: count(), balance: sum(users.balance) })
  .from(users);
`,
    solution: `return db
  .select({ city: users.city, users: count(), balance: sum(users.balance).mapWith(Number) })
  .from(users)
  .groupBy(users.city)
  .having(gte(count(), 2))
  .orderBy(asc(users.city));
`,
    hint: md('Chain ~.groupBy(users.city).having(gte(count(), 2)).orderBy(asc(users.city))~ and use ~sum(users.balance).mapWith(Number)~.'),
    check(ctx) {
      const e = wantArray(ctx); if (e) return e;
      const want = [{ city: 'Delhi', users: 2, balance: 300 }, { city: 'Pune', users: 2, balance: 600 }];
      if (ctx.result.length === 2 && typeof ctx.result[0].balance === 'string') return 'balance is a string. Use sum(users.balance).mapWith(Number).';
      if (!same(ctx.result, want)) return `Expected ${show(want)}, got ${show(ctx.result)}.`;
    },
    success: 'GROUP BY + HAVING in one SQL query. Mumbai (1 user) is filtered out by HAVING, after grouping.',
  },
  {
    id: 'final-4-typeorm-no-comments',
    orm: 'typeorm',
    group: F,
    title: '4 · TypeORM: posts with no comments (LEFT JOIN … IS NULL)',
    body: md(`
**Interviewer:** "Find all posts that have **no comments**, in one query, with TypeORM."

The classic SQL trick is an **anti-join**: ~LEFT JOIN~ the comments, keep the rows where the comment is ~NULL~.

~~~sql
SELECT p.id, p.title FROM posts p
LEFT JOIN comments c ON c.post_id = p.id
WHERE c.id IS NULL
~~~

In TypeORM's QueryBuilder: ~.leftJoin('p.comments', 'c').where('c.id IS NULL')~. (~leftJoin~ joins without selecting; ~leftJoinAndSelect~ also loads the comments.)
`),
    task: md('Return the **titles** of posts with no comments, ordered by ~id~, using **one** SQL query.'),
    starter: `// This loads every post. TODO: use a QueryBuilder with leftJoin + "c.id IS NULL"
const posts = await dataSource.getRepository(Post).find({ order: { id: 'ASC' } });
return posts.map((p) => p.title);
`,
    solution: `const posts = await dataSource
  .getRepository(Post)
  .createQueryBuilder('p')
  .leftJoin('p.comments', 'c')
  .where('c.id IS NULL')
  .orderBy('p.id', 'ASC')
  .getMany();
return posts.map((p) => p.title);
`,
    hint: md('~dataSource.getRepository(Post).createQueryBuilder(\'p\').leftJoin(\'p.comments\', \'c\').where(\'c.id IS NULL\').orderBy(\'p.id\', \'ASC\').getMany()~'),
    check(ctx) {
      const e = wantArray(ctx); if (e) return e;
      const want = ['Draft: Indexes', 'Draft: Testing', 'Node streams'];
      if (!same(ctx.result, want)) return `Expected ${show(want)}, got ${show(ctx.result)}.`;
      if (ctx.dataQueries.length !== 1) return `Use one query (you sent ${ctx.dataQueries.length}).`;
    },
    success: 'An anti-join: LEFT JOIN + IS NULL. The same works in raw SQL, Drizzle (leftJoin + isNull) and Prisma (comments: { none: {} }).',
  },
  {
    id: 'final-5-mongoose-lookup',
    orm: 'mongoose',
    group: F,
    title: '5 · Mongoose: comment counts with $lookup',
    body: md(`
**Interviewer:** "For every post tagged **sql**, show the title and how many comments it has. One round trip to MongoDB."

~~~js
Post.aggregate([
  { $match: { tags: 'sql' } },                  // matches if the array contains 'sql'
  { $lookup: { from: 'comments', localField: '_id', foreignField: 'post', as: 'comments' } },
  { $project: { _id: 0, title: 1, comments: { $size: '$comments' } } },
  { $sort: { comments: -1, title: 1 } },
]);
~~~

~from~ is the **collection name** (~comments~), not the model name. ~$lookup~ is a left outer join, done inside the database — unlike ~populate()~, which sends another query from Node.
`),
    task: md('Return ~[{ title, comments }]~ for posts tagged ~sql~, most comments first, then by title (A→Z). Use **one** aggregate.'),
    starter: `// TODO: add $lookup (from 'comments'), $project with $size, and $sort
return Post.aggregate([
  { $match: { tags: 'sql' } },
  { $project: { _id: 0, title: 1 } },
]);
`,
    solution: `return Post.aggregate([
  { $match: { tags: 'sql' } },
  { $lookup: { from: 'comments', localField: '_id', foreignField: 'post', as: 'comments' } },
  { $project: { _id: 0, title: 1, comments: { $size: '$comments' } } },
  { $sort: { comments: -1, title: 1 } },
]);
`,
    hint: md('~{ $lookup: { from: \'comments\', localField: \'_id\', foreignField: \'post\', as: \'comments\' } }~, then ~{ $project: { _id: 0, title: 1, comments: { $size: \'$comments\' } } }~ and ~{ $sort: { comments: -1, title: 1 } }~.'),
    check(ctx) {
      const e = wantArray(ctx); if (e) return e;
      const want = [
        { title: 'Intro to Prisma', comments: 2 },
        { title: 'Mongo vs Postgres', comments: 1 },
        { title: 'SQL joins explained', comments: 1 },
        { title: 'Draft: Indexes', comments: 0 },
      ];
      if (!same(ctx.result, want)) return `Expected ${show(want)}, got ${show(ctx.result)}.`;
      if (ctx.dataQueries.length !== 1) return `Use one aggregate command (you sent ${ctx.dataQueries.length}).`;
    },
    success: 'One aggregate, joined inside MongoDB. Ties are sorted by title thanks to the second sort key.',
  },
  {
    id: 'final-6-sequelize-transaction',
    orm: 'sequelize',
    group: F,
    title: '6 · Sequelize: create a post with tags, all or nothing',
    body: md(`
**Interviewer:** "Create a post and attach tags by name. If **any** tag does not exist, nothing must be saved."

A **managed** transaction in Sequelize commits when the callback returns and rolls back when it throws:

~~~js
await sequelize.transaction(async (t) => {
  const post = await Post.create({ ... }, { transaction: t });   // pass t to EVERY query
  const tags = await Tag.findAll({ where: { name: names }, transaction: t });
  await post.addTags(tags, { transaction: t });                   // belongsToMany helper
});
~~~

The classic bug: forgetting ~{ transaction: t }~ on one query. That query then runs **outside** the transaction and is not rolled back. (Sequelize can pass ~t~ automatically with CLS: ~Sequelize.useCLS(namespace)~.)
`),
    task: md(`
Finish ~createPost(title, tagNames)~: create a published post for author **1**, find the tags, and if one is missing throw ~new Error('Unknown tag')~. Use a **transaction**.

The starter calls it twice: ~['prisma', 'sql']~ (ok) and ~['prisma', 'nope']~ (must fail and leave **no** post behind). Return value: ~['ok', 'failed: Unknown tag']~.
`),
    starter: `async function createPost(title, tagNames) {
  // TODO: wrap everything in sequelize.transaction(async (t) => { ... }) and pass { transaction: t }
  const post = await Post.create({ title, published: true, authorId: 1 });
  const tags = await Tag.findAll({ where: { name: tagNames } });
  if (tags.length !== tagNames.length) throw new Error('Unknown tag');
  await post.addTags(tags);
}

const out = [];
for (const [title, names] of [['Prisma vs Sequelize', ['prisma', 'sql']], ['Bad post', ['prisma', 'nope']]]) {
  try { await createPost(title, names); out.push('ok'); } catch (e) { out.push('failed: ' + e.message); }
}
return out;
`,
    solution: `async function createPost(title, tagNames) {
  await sequelize.transaction(async (t) => {
    const post = await Post.create({ title, published: true, authorId: 1 }, { transaction: t });
    const tags = await Tag.findAll({ where: { name: tagNames }, transaction: t });
    if (tags.length !== tagNames.length) throw new Error('Unknown tag');
    await post.addTags(tags, { transaction: t });
  });
}

const out = [];
for (const [title, names] of [['Prisma vs Sequelize', ['prisma', 'sql']], ['Bad post', ['prisma', 'nope']]]) {
  try { await createPost(title, names); out.push('ok'); } catch (e) { out.push('failed: ' + e.message); }
}
return out;
`,
    hint: md('~await sequelize.transaction(async (t) => { ... })~ and add ~{ transaction: t }~ to ~create~, ~findAll~ (inside its options) and ~addTags~.'),
    after: async ({ Post, Tag }) => {
      const posts = await Post.findAll({ attributes: ['title'], order: [['id', 'ASC']], raw: true });
      const good = await Post.findOne({ where: { title: 'Prisma vs Sequelize' }, include: [{ model: Tag, as: 'tags' }] });
      return { titles: posts.map((p) => p.title), goodTags: good ? good.tags.map((t) => t.name).sort() : null };
    },
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      if (!same(ctx.result, ['ok', 'failed: Unknown tag'])) return `Return ['ok', 'failed: Unknown tag'], got ${show(ctx.result)}.`;
      const titles = ctx.after?.titles || [];
      if (titles.includes('Bad post')) return '"Bad post" is still in the database. Its create ran outside a transaction (or without { transaction: t }), so it was not rolled back.';
      if (!titles.includes('Prisma vs Sequelize')) return 'The good post was not saved.';
      if (!same(ctx.after.goodTags, ['prisma', 'sql'])) return `The good post should have tags prisma and sql, got ${show(ctx.after.goodTags)}.`;
    },
    success: 'The SQL log shows BEGIN … COMMIT for the first post and BEGIN … ROLLBACK for the second. "Bad post" never stayed.',
  },
];
