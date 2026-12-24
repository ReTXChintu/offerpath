---
id: mongoose-mongodb-odm
title: Mongoose (MongoDB ODM)
order: 10
minutes: 30
interviewWeight: 2
topics: [mongoose, mongodb]
---

## step mongoose-schema-validation
title: Schema, model and validation
kind: code
lang: javascript
check: lib
minutes: 6

### concept
MongoDB itself has **no schema**. Any document can have any shape.
**Mongoose** adds a schema **in your Node app**. It is an **ODM** (Object Document Mapper), not an ORM.

```js
const userSchema = new Schema({
  email:   { type: String, required: true, unique: true, lowercase: true, trim: true },
  name:    { type: String, required: [true, 'name is required'], minlength: 2 },
  role:    { type: String, enum: ['USER', 'ADMIN'], default: 'USER' },
  balance: { type: Number, default: 0, min: [0, 'balance cannot be negative'] },
  profile: { bio: String },                // embedded sub-document (1-1)
});
export const User = mongoose.model('User', userSchema); // collection "users"
```

## What each option does
- **required / enum / min / minlength / match** are **validators**. They run in Node **before** `save()` / `create()`.
- **lowercase / trim / default** are **setters / defaults**. They change the value before it is saved.
- `[true, 'message']` or `[0, 'message']` = a **custom error message**.

## The ValidationError
When validation fails, Mongoose throws `err.name === 'ValidationError'`.
`err.errors` is an object with **one key per bad field**:

```js
try { await User.create({ name: 'N', role: 'BOSS' }); }
catch (err) {
  Object.keys(err.errors);        // ['email', 'name', 'role']
  err.errors.role.message;        // '`BOSS` is not a valid enum value for path `role`.'
}
```

## Trap: `unique` is NOT a validator
`unique: true` only tells Mongoose to **create a unique index** in MongoDB.
The check happens **in the database**, so the error is a **MongoServerError with code 11000** (E11000 duplicate key), not a ValidationError.
If the index was never built (for example `autoIndex: false` in production), duplicates get in.

## Trap: validators on updates
`updateOne` / `findOneAndUpdate` do **not** run validators by default. Pass `{ runValidators: true }`.
Even then, update validators only run for some operators (like `$set`), not for `$inc`.

### interview
"Mongoose gives MongoDB a schema at the application level. Validators like required, enum and min run in Node before save, and a failure throws a ValidationError with one entry per field in err.errors. unique is not a validator — it creates a unique index, so a duplicate fails in the database with error code 11000. And updates skip validators unless I pass runValidators: true."

### task
Fill the three TODOs and return `{ invalidFields, balanceMessage, savedEmail, duplicateCode }`:

1. The first `create` fails. Put the **sorted keys** of `err.errors` in `invalidFields`, and the **message of the balance error** in `balanceMessage`.
2. Create a valid user: email `'  NEHA@Example.com '`, name `'Neha'`, city `'Pune'`. Save the **stored** `email` in `savedEmail` (see what lowercase + trim did).
3. Try to create a user with email `'ASHA@example.com'` (Asha already exists). Catch the error and save `err.code` in `duplicateCode`.


Your code is the body of an async function on a fresh copy of the sample database. It can use: `mongoose, User, Post, Comment`. `return` the value the task asks for.

### hints
1. `Object.keys(err.errors).sort()`. For the duplicate: lowercase turns ASHA@example.com into asha@example.com, which already exists, so MongoDB answers with `err.code === 11000`.

## step mongoose-find-populate
title: find, select, sort, limit and populate
kind: code
lang: javascript
check: lib
minutes: 6

### concept
## Reading documents
```js
await Post.find({ published: true })     // filter (like WHERE)
  .select('title views author')          // only these fields (projection). '-content' = all except content
  .sort({ views: -1 })                   // -1 = descending
  .skip(0).limit(3);                     // pagination
await User.findById(id);                 // by _id
await User.findOne({ email: 'asha@example.com' });
```
Filters use Mongo operators: `$gt`, `$gte`, `$in`, `$regex`, `$or`, `$and`, `$exists`, `$elemMatch`.
A query is **lazy** — it runs only when you `await` it (or call `.exec()`).

## populate = "fill in the reference"
`Post.author` stores only an **ObjectId** (`ref: 'User'`). `populate('author', 'name')` replaces the id with the user document.

**populate is not a JOIN.** Mongoose sends a **second query**:
```
db.posts.find({ published: true }, { limit: 3, sort: { views: -1 } })
db.users.find({ _id: { $in: [id1, id2, id3] } }, { projection: { name: 1 } })
```
So it is **1 + 1 queries per populated path** (it batches ids with `$in`). Nested populate adds more round trips.

## The N+1 trap
If you load posts and then call `User.findById` **inside a loop**, you send **1 + N** queries.
With 3 posts that is 4 commands; with 1000 posts it is 1001. This is the classic **N+1 problem**.
Fix: `populate` (2 queries) or one `$lookup` in an aggregation (1 query, a real server-side join).
Watch the **command count** in the output panel on the right.

### interview
"populate is not a join. It runs the main query, collects the referenced ids, and sends one more find with $in for each populated path. So it is 1+1, not N+1 — but a loop of findById is N+1. If I need a real server-side join, filtering or sorting on the joined data, I use an aggregation with $lookup."

### task
The starter works, but it has the **N+1 problem**: 1 query for posts + 1 query per post for the author = **4 commands**.

Rewrite it with **populate** so it sends only **2 commands**.
Keep the same result: the top 3 **published** posts by **views** (highest first), with only `title`, `views` and `author` (with the author's `name`). Do not load `content`.


Your code is the body of an async function on a fresh copy of the sample database. It can use: `mongoose, User, Post, Comment`. `return` the value the task asks for.

### hints
1. Delete the loop. Add `.populate('author', 'name')` to the query chain and return the query.

## step mongoose-aggregate-lookup
title: Aggregation pipeline and $lookup
kind: code
lang: javascript
check: lib
minutes: 6

### concept
An **aggregation pipeline** is a list of **stages**. Each stage takes documents in and passes documents out. It runs **inside MongoDB**, in one command.

| Stage | SQL idea | Example |
|---|---|---|
| `$match` | WHERE | `{ $match: { published: true } }` |
| `$group` | GROUP BY | `{ $group: { _id: '$author', total: { $sum: '$views' }, n: { $sum: 1 } } }` |
| `$sort` | ORDER BY | `{ $sort: { total: -1 } }` |
| `$lookup` | LEFT JOIN | `{ $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } }` |
| `$unwind` | (array → rows) | `{ $unwind: '$user' }` |
| `$project` | SELECT columns | `{ $project: { _id: 0, name: '$user.name', total: 1 } }` |
| `$limit` / `$skip` | LIMIT / OFFSET | `{ $limit: 10 }` |

## Tips for interviews
- Put **`$match` first**. It can use an index and makes later stages smaller.
- `$lookup` **always returns an array** (`as: 'user'`). Use `$unwind` to turn it into one object.
- In `$lookup`, `from` is the **collection name** (`'users'`), not the model name (`'User'`).
- `Model.aggregate()` returns **plain objects**. No casting: a string id in `$match` does **not** become an ObjectId automatically — use `new mongoose.Types.ObjectId(id)`.
- `$lookup` vs `populate`: `$lookup` is 1 command and you can filter/sort on the joined data; populate is simpler but is extra queries done by Node.

### interview
"An aggregation pipeline is a list of stages that run inside MongoDB: $match like WHERE, $group like GROUP BY, $lookup like a LEFT JOIN, $unwind to flatten the joined array, and $project to shape the output. I put $match first so it can use an index. aggregate returns plain objects and does not cast types, so I convert ids to ObjectId myself."

### task
Return the **total views per author** for **published** posts, highest first, in **one** aggregate command.
Each item: `{ name, totalViews, posts }` (author name, sum of views, number of posts). No `_id` in the output.

Expected: Asha 420 (2 posts), Ravi 280 (2), Meera 150 (1), Kiran 60 (1).


Your code is the body of an async function on a fresh copy of the sample database. It can use: `mongoose, User, Post, Comment`. `return` the value the task asks for.

### hints
1. After `$group`, `_id` is the author ObjectId. `$lookup` with `from: 'users'`, `localField: '_id'`, `foreignField: '_id'` brings the user as an array; `$unwind` makes it one object; `$project` picks `name: '$user.name'`.

## step mongoose-lean-indexes
title: lean() and indexes
kind: code
lang: javascript
check: lib
minutes: 6

### concept
## lean()
By default, `find()` returns **Mongoose documents**: full objects with getters, setters, change tracking, `save()`, virtuals.
This costs memory and CPU. `.lean()` returns **plain JavaScript objects** instead — often **3–5× less memory** and faster.

Use **lean** for **read-only** work: API responses, reports, lists.
Do **not** use lean when you will call `doc.save()`, or need virtuals, getters or defaults on read.

```js
const posts = await Post.find({ published: true }).lean();
posts[0] instanceof mongoose.Document; // false — a plain object
```

## Indexes
Without an index, MongoDB reads **every document** (`COLLSCAN`). With an index it jumps to the right ones (`IXSCAN`).

```js
postSchema.index({ author: 1 });               // single field (also: { index: true } on the field)
postSchema.index({ tags: 1, views: -1 });      // compound: filter by tags, sort by views
userSchema.index({ email: 1 }, { unique: true });
```
- **Compound index rule (ESR):** fields for **E**quality first, then **S**ort, then **R**ange.
- An index on an array field (`tags`) is a **multikey index**: one entry per array element.
- Mongoose builds schema indexes on startup (`autoIndex`). In production, teams often turn this off and create indexes in a migration script.
- Check a query with `.explain()`: look for `IXSCAN` (good) or `COLLSCAN` (full scan).
- Indexes are not free: every insert/update must update them too.

### interview
"lean() skips hydration, so I get plain objects instead of full Mongoose documents. It is much lighter, so I use it for read-only endpoints, but not when I need save, virtuals or getters. For speed I add indexes that match my queries — compound indexes follow equality, sort, range — and I check with explain that the plan is IXSCAN, not COLLSCAN."

### task
Return `{ posts, usedIndex }`:

1. Create a compound index `{ tags: 1, views: -1 }` on the posts collection (`Post.collection.createIndex(...)`). In a real app you would put it in the schema; here the schema is fixed.
2. `posts` = **published** posts that have the tag `'sql'`, sorted by **views** (highest first), only `title` and `views`, as **plain objects** (`lean()`).
3. `usedIndex` = `true` if `.explain()` of the same query shows `IXSCAN` (tip: `JSON.stringify(plan).includes('IXSCAN')`).


Your code is the body of an async function on a fresh copy of the sample database. It can use: `mongoose, User, Post, Comment`. `return` the value the task asks for.

### hints
1. `await Post.collection.createIndex({ tags: 1, views: -1 })`, then add `.lean()` at the end of the find chain, then `await Post.find(q).sort({ views: -1 }).explain('queryPlanner')`.

## step mongoose-transactions
title: Transactions (need a replica set)
kind: code
lang: javascript
check: lib
minutes: 6

### concept
A single-document write in MongoDB is **always atomic**. That is why embedding often removes the need for transactions.
For writes to **many documents** that must succeed or fail **together** (money transfer, order + stock), you need a **multi-document transaction**.

## Why a replica set?
Transactions are built on **sessions** and the **oplog** (the replication log). A standalone `mongod` has no oplog, so MongoDB refuses:
*"Transaction numbers are only allowed on a replica set member or mongos"*.
In development you run a **1-node replica set** (`mongod --replSet rs0` + `rs.initiate()`). Atlas is always a replica set.
This playground uses a 1-node in-memory replica set, so transactions really work here.

## The code
```js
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
```
- **Pass `{ session }` to every query** inside. A query without it runs **outside** the transaction and is **not** rolled back. This is the most common bug.
- `withTransaction` commits at the end, **aborts** if your callback throws (and rethrows the error), and **retries** on transient errors (like write conflicts).
- Manual style: `session.startTransaction()`, `commitTransaction()`, `abortTransaction()`.
- Keep transactions short (default limit 60 s). Prefer a good document design first.

### interview
"Single-document writes are already atomic in MongoDB, so I first try to model data so one write is enough. When I need several documents to change together, I use a session and session.withTransaction, and I pass the session to every operation. Transactions need a replica set because they rely on sessions and the oplog — locally I run a one-node replica set."

### task
`transfer()` credits the receiver, then debits the sender (only if the sender has enough money).
The starter has **no transaction**. Run it: Ravi has only 300, so the first transfer of 400 fails — but Asha **already got +400**. Money appeared from nowhere!

Fix `transfer()` with a session and `withTransaction` (pass `{ session }` to both updates).
After your code: the failed transfer is **rolled back**, and the second transfer (Meera → Kiran, 50) is **committed**.
Expected balances: Asha 500, Ravi 300, Meera 150, Kiran 150, Zoya 0. Return value stays `['failed: Not enough money', 'ok']`.


Your code is the body of an async function on a fresh copy of the sample database. It can use: `mongoose, User, Post, Comment`. `return` the value the task asks for.

### hints
1. Inside `transfer`: `const session = await mongoose.startSession(); try { await session.withTransaction(async () => { ...both updates with { session }... }); } finally { await session.endSession(); }`
