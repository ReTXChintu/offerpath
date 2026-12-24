// Mongoose (MongoDB ODM) lessons.
import { basics, show, same } from './helpers.js';

const group = 'Mongoose (MongoDB ODM)';
const finds = (ctx) => ctx.queries.filter((q) => /\.(find|findOne|aggregate|countDocuments)\(/.test(q));

export default [
  // 1 ─────────────────────────────────────────────────────────────
  {
    id: 'mongoose-schema-validation',
    orm: 'mongoose',
    group,
    title: 'Schema, model and validation',
    body: `
MongoDB itself has **no schema**. Any document can have any shape.
**Mongoose** adds a schema **in your Node app**. It is an **ODM** (Object Document Mapper), not an ORM.

\`\`\`js
const userSchema = new Schema({
  email:   { type: String, required: true, unique: true, lowercase: true, trim: true },
  name:    { type: String, required: [true, 'name is required'], minlength: 2 },
  role:    { type: String, enum: ['USER', 'ADMIN'], default: 'USER' },
  balance: { type: Number, default: 0, min: [0, 'balance cannot be negative'] },
  profile: { bio: String },                // embedded sub-document (1-1)
});
export const User = mongoose.model('User', userSchema); // collection "users"
\`\`\`

## What each option does
- **required / enum / min / minlength / match** are **validators**. They run in Node **before** \`save()\` / \`create()\`.
- **lowercase / trim / default** are **setters / defaults**. They change the value before it is saved.
- \`[true, 'message']\` or \`[0, 'message']\` = a **custom error message**.

## The ValidationError
When validation fails, Mongoose throws \`err.name === 'ValidationError'\`.
\`err.errors\` is an object with **one key per bad field**:

\`\`\`js
try { await User.create({ name: 'N', role: 'BOSS' }); }
catch (err) {
  Object.keys(err.errors);        // ['email', 'name', 'role']
  err.errors.role.message;        // '\`BOSS\` is not a valid enum value for path \`role\`.'
}
\`\`\`

## Trap: \`unique\` is NOT a validator
\`unique: true\` only tells Mongoose to **create a unique index** in MongoDB.
The check happens **in the database**, so the error is a **MongoServerError with code 11000** (E11000 duplicate key), not a ValidationError.
If the index was never built (for example \`autoIndex: false\` in production), duplicates get in.

## Trap: validators on updates
\`updateOne\` / \`findOneAndUpdate\` do **not** run validators by default. Pass \`{ runValidators: true }\`.
Even then, update validators only run for some operators (like \`$set\`), not for \`$inc\`.
`,
    say: `
"Mongoose gives MongoDB a schema at the application level. Validators like required, enum and min run in Node before save, and a failure throws a ValidationError with one entry per field in err.errors. unique is not a validator — it creates a unique index, so a duplicate fails in the database with error code 11000. And updates skip validators unless I pass runValidators: true."
`,
    task: `
Fill the three TODOs and return \`{ invalidFields, balanceMessage, savedEmail, duplicateCode }\`:

1. The first \`create\` fails. Put the **sorted keys** of \`err.errors\` in \`invalidFields\`, and the **message of the balance error** in \`balanceMessage\`.
2. Create a valid user: email \`'  NEHA@Example.com '\`, name \`'Neha'\`, city \`'Pune'\`. Save the **stored** \`email\` in \`savedEmail\` (see what lowercase + trim did).
3. Try to create a user with email \`'ASHA@example.com'\` (Asha already exists). Catch the error and save \`err.code\` in \`duplicateCode\`.
`,
    starter: `let invalidFields = null;
let balanceMessage = null;
try {
  await User.create({ email: 'x@example.com', name: 'N', role: 'BOSS', balance: -5 });
} catch (err) {
  console.log(err.name); // ValidationError
  // TODO 1: invalidFields = sorted keys of err.errors
  // TODO 1: balanceMessage = the message of the balance error
}

let savedEmail = null;
// TODO 2: create Neha with email '  NEHA@Example.com ' and read back user.email

let duplicateCode = null;
// TODO 3: create a user with email 'ASHA@example.com', catch the error, keep err.code

return { invalidFields, balanceMessage, savedEmail, duplicateCode };
`,
    solution: `let invalidFields = null;
let balanceMessage = null;
try {
  await User.create({ email: 'x@example.com', name: 'N', role: 'BOSS', balance: -5 });
} catch (err) {
  console.log(err.name); // ValidationError
  invalidFields = Object.keys(err.errors).sort();
  balanceMessage = err.errors.balance.message;
}

const neha = await User.create({ email: '  NEHA@Example.com ', name: 'Neha', city: 'Pune' });
const savedEmail = neha.email; // 'neha@example.com'

let duplicateCode = null;
try {
  await User.create({ email: 'ASHA@example.com', name: 'Copy of Asha' });
} catch (err) {
  console.log(err.name, err.message.slice(0, 60)); // MongoServerError E11000 ...
  duplicateCode = err.code; // 11000
}

return { invalidFields, balanceMessage, savedEmail, duplicateCode };
`,
    hint: '`Object.keys(err.errors).sort()`. For the duplicate: lowercase turns ASHA@example.com into asha@example.com, which already exists, so MongoDB answers with `err.code === 11000`.',
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      const r = ctx.result;
      if (!same(r.invalidFields, ['balance', 'name', 'role'])) return `invalidFields should be ["balance","name","role"] (sorted keys of err.errors), got ${show(r.invalidFields)}.`;
      if (r.balanceMessage !== 'balance cannot be negative') return `balanceMessage should be the custom message from the schema, got ${show(r.balanceMessage)}.`;
      if (r.savedEmail !== 'neha@example.com') return `savedEmail should be "neha@example.com" (lowercase + trim ran before save), got ${show(r.savedEmail)}.`;
      if (r.duplicateCode !== 11000) return `duplicateCode should be 11000 (MongoDB duplicate key error from the unique index), got ${show(r.duplicateCode)}.`;
      return undefined;
    },
    success: 'Correct. Validators run in Node (ValidationError); unique is an index, so duplicates fail in MongoDB with code 11000.',
  },

  // 2 ─────────────────────────────────────────────────────────────
  {
    id: 'mongoose-find-populate',
    orm: 'mongoose',
    group,
    title: 'find, select, sort, limit and populate',
    body: `
## Reading documents
\`\`\`js
await Post.find({ published: true })     // filter (like WHERE)
  .select('title views author')          // only these fields (projection). '-content' = all except content
  .sort({ views: -1 })                   // -1 = descending
  .skip(0).limit(3);                     // pagination
await User.findById(id);                 // by _id
await User.findOne({ email: 'asha@example.com' });
\`\`\`
Filters use Mongo operators: \`$gt\`, \`$gte\`, \`$in\`, \`$regex\`, \`$or\`, \`$and\`, \`$exists\`, \`$elemMatch\`.
A query is **lazy** — it runs only when you \`await\` it (or call \`.exec()\`).

## populate = "fill in the reference"
\`Post.author\` stores only an **ObjectId** (\`ref: 'User'\`). \`populate('author', 'name')\` replaces the id with the user document.

**populate is not a JOIN.** Mongoose sends a **second query**:
\`\`\`
db.posts.find({ published: true }, { limit: 3, sort: { views: -1 } })
db.users.find({ _id: { $in: [id1, id2, id3] } }, { projection: { name: 1 } })
\`\`\`
So it is **1 + 1 queries per populated path** (it batches ids with \`$in\`). Nested populate adds more round trips.

## The N+1 trap
If you load posts and then call \`User.findById\` **inside a loop**, you send **1 + N** queries.
With 3 posts that is 4 commands; with 1000 posts it is 1001. This is the classic **N+1 problem**.
Fix: \`populate\` (2 queries) or one \`$lookup\` in an aggregation (1 query, a real server-side join).
Watch the **command count** in the output panel on the right.
`,
    say: `
"populate is not a join. It runs the main query, collects the referenced ids, and sends one more find with $in for each populated path. So it is 1+1, not N+1 — but a loop of findById is N+1. If I need a real server-side join, filtering or sorting on the joined data, I use an aggregation with $lookup."
`,
    task: `
The starter works, but it has the **N+1 problem**: 1 query for posts + 1 query per post for the author = **4 commands**.

Rewrite it with **populate** so it sends only **2 commands**.
Keep the same result: the top 3 **published** posts by **views** (highest first), with only \`title\`, \`views\` and \`author\` (with the author's \`name\`). Do not load \`content\`.
`,
    starter: `const posts = await Post.find({ published: true })
  .select('title views author')
  .sort({ views: -1 })
  .limit(3);

// TODO: this loop is N+1 — one extra query per post. Replace it with .populate('author', 'name')
const out = [];
for (const p of posts) {
  const author = await User.findById(p.author).select('name');
  out.push({ title: p.title, views: p.views, author: { name: author.name } });
}
return out;
`,
    solution: `return Post.find({ published: true })
  .select('title views author')
  .sort({ views: -1 })
  .limit(3)
  .populate('author', 'name'); // one extra query with $in, not one per post
`,
    hint: 'Delete the loop. Add `.populate(\'author\', \'name\')` to the query chain and return the query.',
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      const r = ctx.result;
      if (!Array.isArray(r) || r.length !== 3) return `Expected 3 posts, got ${show(r)}.`;
      const titles = r.map((p) => p.title);
      if (!same(titles, ['SQL joins explained', 'NestJS tips', 'React hooks'])) return `Wrong posts or order. Expected ["SQL joins explained","NestJS tips","React hooks"], got ${show(titles)}.`;
      const names = r.map((p) => p.author && p.author.name);
      if (!same(names, ['Asha', 'Ravi', 'Meera'])) return `Each post needs author.name. Got ${show(names)}.`;
      if (r.some((p) => 'content' in p)) return 'Do not load `content`. Use `.select(\'title views author\')`.';
      const n = finds(ctx).length;
      if (n > 2) return `You sent ${n} commands to MongoDB. That is N+1 (one per post). Use populate to get it down to 2.`;
      return undefined;
    },
    success: '2 commands instead of 4. populate batches all author ids into one $in query.',
  },

  // 3 ─────────────────────────────────────────────────────────────
  {
    id: 'mongoose-aggregate-lookup',
    orm: 'mongoose',
    group,
    title: 'Aggregation pipeline and $lookup',
    body: `
An **aggregation pipeline** is a list of **stages**. Each stage takes documents in and passes documents out. It runs **inside MongoDB**, in one command.

| Stage | SQL idea | Example |
|---|---|---|
| \`$match\` | WHERE | \`{ $match: { published: true } }\` |
| \`$group\` | GROUP BY | \`{ $group: { _id: '$author', total: { $sum: '$views' }, n: { $sum: 1 } } }\` |
| \`$sort\` | ORDER BY | \`{ $sort: { total: -1 } }\` |
| \`$lookup\` | LEFT JOIN | \`{ $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } }\` |
| \`$unwind\` | (array → rows) | \`{ $unwind: '$user' }\` |
| \`$project\` | SELECT columns | \`{ $project: { _id: 0, name: '$user.name', total: 1 } }\` |
| \`$limit\` / \`$skip\` | LIMIT / OFFSET | \`{ $limit: 10 }\` |

## Tips for interviews
- Put **\`$match\` first**. It can use an index and makes later stages smaller.
- \`$lookup\` **always returns an array** (\`as: 'user'\`). Use \`$unwind\` to turn it into one object.
- In \`$lookup\`, \`from\` is the **collection name** (\`'users'\`), not the model name (\`'User'\`).
- \`Model.aggregate()\` returns **plain objects**. No casting: a string id in \`$match\` does **not** become an ObjectId automatically — use \`new mongoose.Types.ObjectId(id)\`.
- \`$lookup\` vs \`populate\`: \`$lookup\` is 1 command and you can filter/sort on the joined data; populate is simpler but is extra queries done by Node.
`,
    say: `
"An aggregation pipeline is a list of stages that run inside MongoDB: $match like WHERE, $group like GROUP BY, $lookup like a LEFT JOIN, $unwind to flatten the joined array, and $project to shape the output. I put $match first so it can use an index. aggregate returns plain objects and does not cast types, so I convert ids to ObjectId myself."
`,
    task: `
Return the **total views per author** for **published** posts, highest first, in **one** aggregate command.
Each item: \`{ name, totalViews, posts }\` (author name, sum of views, number of posts). No \`_id\` in the output.

Expected: Asha 420 (2 posts), Ravi 280 (2), Meera 150 (1), Kiran 60 (1).
`,
    starter: `return Post.aggregate([
  { $match: { published: true } },
  // TODO: $group by '$author' -> totalViews: { $sum: '$views' }, posts: { $sum: 1 }
  // TODO: $sort by totalViews, highest first
  // TODO: $lookup from 'users' (localField '_id', foreignField '_id', as 'user')
  // TODO: $unwind '$user'
  // TODO: $project { _id: 0, name: '$user.name', totalViews: 1, posts: 1 }
]);
`,
    solution: `return Post.aggregate([
  { $match: { published: true } },
  { $group: { _id: '$author', totalViews: { $sum: '$views' }, posts: { $sum: 1 } } },
  { $sort: { totalViews: -1 } },
  { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
  { $unwind: '$user' },
  { $project: { _id: 0, name: '$user.name', totalViews: 1, posts: 1 } },
]);
`,
    hint: 'After `$group`, `_id` is the author ObjectId. `$lookup` with `from: \'users\'`, `localField: \'_id\'`, `foreignField: \'_id\'` brings the user as an array; `$unwind` makes it one object; `$project` picks `name: \'$user.name\'`.',
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      const r = ctx.result;
      if (!Array.isArray(r)) return `Expected an array, got ${show(r)}.`;
      const want = [['Asha', 420, 2], ['Ravi', 280, 2], ['Meera', 150, 1], ['Kiran', 60, 1]];
      if (r.length !== 4) return `Expected 4 authors (only published posts), got ${r.length}: ${show(r)}.`;
      if (r.some((x) => x.name === undefined)) return 'Each item needs `name`. Did you $lookup the users, $unwind, and $project name: \'$user.name\'?';
      for (let i = 0; i < 4; i++) {
        const [name, total, posts] = want[i];
        const x = r[i];
        if (x.name !== name || x.totalViews !== total || x.posts !== posts) return `Item ${i + 1} should be { name: "${name}", totalViews: ${total}, posts: ${posts} }, got ${show(x)}. Check $group and $sort.`;
      }
      if (r.some((x) => '_id' in x)) return 'Remove `_id` from the output with `$project: { _id: 0, ... }`.';
      const n = finds(ctx).length;
      if (n !== 1 || !ctx.queries.some((q) => q.includes('.aggregate('))) return `Do it in ONE aggregate command (you sent ${n}).`;
      return undefined;
    },
    success: 'One command, a real join inside MongoDB. That is the $lookup advantage over populate.',
  },

  // 4 ─────────────────────────────────────────────────────────────
  {
    id: 'mongoose-lean-indexes',
    orm: 'mongoose',
    group,
    title: 'lean() and indexes',
    body: `
## lean()
By default, \`find()\` returns **Mongoose documents**: full objects with getters, setters, change tracking, \`save()\`, virtuals.
This costs memory and CPU. \`.lean()\` returns **plain JavaScript objects** instead — often **3–5× less memory** and faster.

Use **lean** for **read-only** work: API responses, reports, lists.
Do **not** use lean when you will call \`doc.save()\`, or need virtuals, getters or defaults on read.

\`\`\`js
const posts = await Post.find({ published: true }).lean();
posts[0] instanceof mongoose.Document; // false — a plain object
\`\`\`

## Indexes
Without an index, MongoDB reads **every document** (\`COLLSCAN\`). With an index it jumps to the right ones (\`IXSCAN\`).

\`\`\`js
postSchema.index({ author: 1 });               // single field (also: { index: true } on the field)
postSchema.index({ tags: 1, views: -1 });      // compound: filter by tags, sort by views
userSchema.index({ email: 1 }, { unique: true });
\`\`\`
- **Compound index rule (ESR):** fields for **E**quality first, then **S**ort, then **R**ange.
- An index on an array field (\`tags\`) is a **multikey index**: one entry per array element.
- Mongoose builds schema indexes on startup (\`autoIndex\`). In production, teams often turn this off and create indexes in a migration script.
- Check a query with \`.explain()\`: look for \`IXSCAN\` (good) or \`COLLSCAN\` (full scan).
- Indexes are not free: every insert/update must update them too.
`,
    say: `
"lean() skips hydration, so I get plain objects instead of full Mongoose documents. It is much lighter, so I use it for read-only endpoints, but not when I need save, virtuals or getters. For speed I add indexes that match my queries — compound indexes follow equality, sort, range — and I check with explain that the plan is IXSCAN, not COLLSCAN."
`,
    task: `
Return \`{ posts, usedIndex }\`:

1. Create a compound index \`{ tags: 1, views: -1 }\` on the posts collection (\`Post.collection.createIndex(...)\`). In a real app you would put it in the schema; here the schema is fixed.
2. \`posts\` = **published** posts that have the tag \`'sql'\`, sorted by **views** (highest first), only \`title\` and \`views\`, as **plain objects** (\`lean()\`).
3. \`usedIndex\` = \`true\` if \`.explain()\` of the same query shows \`IXSCAN\` (tip: \`JSON.stringify(plan).includes('IXSCAN')\`).
`,
    starter: `// TODO 1: create the compound index { tags: 1, views: -1 }

// TODO 2: add .lean() so you get plain objects, not Mongoose documents
const posts = await Post.find({ tags: 'sql', published: true })
  .select('title views')
  .sort({ views: -1 });

// TODO 3: run the same query with .explain() and look for 'IXSCAN'
const usedIndex = false;

return { posts, usedIndex };
`,
    solution: `await Post.collection.createIndex({ tags: 1, views: -1 });

const query = { tags: 'sql', published: true };
const posts = await Post.find(query)
  .select('title views')
  .sort({ views: -1 })
  .lean(); // plain objects, no hydration

const plan = await Post.find(query).sort({ views: -1 }).explain('queryPlanner');
const usedIndex = JSON.stringify(plan).includes('IXSCAN');

return { posts, usedIndex };
`,
    hint: '`await Post.collection.createIndex({ tags: 1, views: -1 })`, then add `.lean()` at the end of the find chain, then `await Post.find(q).sort({ views: -1 }).explain(\'queryPlanner\')`.',
    async after(args, raw) {
      const indexes = await args.Post.collection.indexes();
      const first = raw && Array.isArray(raw.posts) ? raw.posts[0] : undefined;
      return {
        isDocument: first instanceof args.mongoose.Document,
        hasIndex: indexes.some((i) => same(i.key, { tags: 1, views: -1 })),
      };
    },
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      const r = ctx.result;
      if (!r || !Array.isArray(r.posts)) return `Return { posts, usedIndex }. Got ${show(r)}.`;
      const titles = r.posts.map((p) => p.title);
      if (!same(titles, ['SQL joins explained', 'Intro to Prisma', 'Mongo vs Postgres'])) return `posts should be ["SQL joins explained","Intro to Prisma","Mongo vs Postgres"] (published, tag sql, views high→low). Got ${show(titles)}.`;
      if (r.posts.some((p) => 'content' in p)) return 'Only `title` and `views` (plus _id) — use `.select(\'title views\')`.';
      if (!ctx.after) return 'Could not inspect your result.';
      if (!ctx.after.hasIndex) return 'The index { tags: 1, views: -1 } does not exist. Create it with Post.collection.createIndex(...).';
      if (ctx.after.isDocument) return '`posts` are still Mongoose documents. Add `.lean()` to get plain objects.';
      if (r.usedIndex !== true) return '`usedIndex` should be true. Run the query with `.explain()` and check the plan for IXSCAN.';
      return undefined;
    },
    success: 'Plain objects (lean) and an IXSCAN plan. That is the read-path performance story for Mongoose.',
  },

  // 5 ─────────────────────────────────────────────────────────────
  {
    id: 'mongoose-transactions',
    orm: 'mongoose',
    group,
    title: 'Transactions (need a replica set)',
    body: `
A single-document write in MongoDB is **always atomic**. That is why embedding often removes the need for transactions.
For writes to **many documents** that must succeed or fail **together** (money transfer, order + stock), you need a **multi-document transaction**.

## Why a replica set?
Transactions are built on **sessions** and the **oplog** (the replication log). A standalone \`mongod\` has no oplog, so MongoDB refuses:
*"Transaction numbers are only allowed on a replica set member or mongos"*.
In development you run a **1-node replica set** (\`mongod --replSet rs0\` + \`rs.initiate()\`). Atlas is always a replica set.
This playground uses a 1-node in-memory replica set, so transactions really work here.

## The code
\`\`\`js
const session = await mongoose.startSession();
try {
  await session.withTransaction(async () => {
    await User.updateOne({ _id: a }, { $inc: { balance: -100 } }, { session });
    await User.updateOne({ _id: b }, { $inc: { balance: 100 } }, { session });
    // throw here -> BOTH updates are rolled back
  });
} finally {
  await session.endSession();
}
\`\`\`
- **Pass \`{ session }\` to every query** inside. A query without it runs **outside** the transaction and is **not** rolled back. This is the most common bug.
- \`withTransaction\` commits at the end, **aborts** if your callback throws (and rethrows the error), and **retries** on transient errors (like write conflicts).
- Manual style: \`session.startTransaction()\`, \`commitTransaction()\`, \`abortTransaction()\`.
- Keep transactions short (default limit 60 s). Prefer a good document design first.
`,
    say: `
"Single-document writes are already atomic in MongoDB, so I first try to model data so one write is enough. When I need several documents to change together, I use a session and session.withTransaction, and I pass the session to every operation. Transactions need a replica set because they rely on sessions and the oplog — locally I run a one-node replica set."
`,
    task: `
\`transfer()\` credits the receiver, then debits the sender (only if the sender has enough money).
The starter has **no transaction**. Run it: Ravi has only 300, so the first transfer of 400 fails — but Asha **already got +400**. Money appeared from nowhere!

Fix \`transfer()\` with a session and \`withTransaction\` (pass \`{ session }\` to both updates).
After your code: the failed transfer is **rolled back**, and the second transfer (Meera → Kiran, 50) is **committed**.
Expected balances: Asha 500, Ravi 300, Meera 150, Kiran 150, Zoya 0. Return value stays \`['failed: Not enough money', 'ok']\`.
`,
    starter: `async function transfer(fromEmail, toEmail, amount) {
  // TODO: const session = await mongoose.startSession();
  // TODO: wrap both updates in session.withTransaction(async () => { ... })
  // TODO: pass { session } as the 3rd argument of BOTH updateOne calls
  // TODO: end the session in a finally block
  await User.updateOne({ email: toEmail }, { $inc: { balance: amount } });
  const r = await User.updateOne(
    { email: fromEmail, balance: { $gte: amount } },
    { $inc: { balance: -amount } },
  );
  if (r.modifiedCount === 0) throw new Error('Not enough money');
}

const results = [];
for (const [from, to, amount] of [
  ['ravi@example.com', 'asha@example.com', 400],  // must fail and roll back
  ['meera@example.com', 'kiran@example.com', 50], // must succeed
]) {
  try { await transfer(from, to, amount); results.push('ok'); }
  catch (e) { results.push('failed: ' + e.message); }
}
return results;
`,
    solution: `async function transfer(fromEmail, toEmail, amount) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await User.updateOne({ email: toEmail }, { $inc: { balance: amount } }, { session });
      const r = await User.updateOne(
        { email: fromEmail, balance: { $gte: amount } },
        { $inc: { balance: -amount } },
        { session },
      );
      if (r.modifiedCount === 0) throw new Error('Not enough money'); // -> abort + rethrow
    });
  } finally {
    await session.endSession();
  }
}

const results = [];
for (const [from, to, amount] of [
  ['ravi@example.com', 'asha@example.com', 400],
  ['meera@example.com', 'kiran@example.com', 50],
]) {
  try { await transfer(from, to, amount); results.push('ok'); }
  catch (e) { results.push('failed: ' + e.message); }
}
return results;
`,
    hint: 'Inside `transfer`: `const session = await mongoose.startSession(); try { await session.withTransaction(async () => { ...both updates with { session }... }); } finally { await session.endSession(); }`',
    async after(args) {
      const users = await args.User.find().sort({ _id: 1 }).lean();
      return Object.fromEntries(users.map((u) => [u.name, u.balance]));
    },
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      if (!same(ctx.result, ['failed: Not enough money', 'ok'])) return `Return value should be ["failed: Not enough money","ok"], got ${show(ctx.result)}.`;
      const bal = ctx.after || {};
      if (bal.Asha === 900) return 'Asha has 900: she got +400 but Ravi paid nothing. The credit was not rolled back — use withTransaction and pass { session } to BOTH updates.';
      const want = { Asha: 500, Ravi: 300, Meera: 150, Kiran: 150, Zoya: 0 };
      if (!same(bal, want)) return `Balances after your code: ${show(bal)}. Expected ${show(want)}.`;
      if (!/withTransaction|startTransaction/.test(ctx.code)) return 'Use a transaction (session.withTransaction or startTransaction).';
      return undefined;
    },
    success: 'The failed transfer rolled back, the good one committed. All or nothing.',
  },
];
