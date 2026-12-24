---
id: sequelize
title: Sequelize
order: 9
minutes: 12
interviewWeight: 2
topics: [orm, sequelize]
---

## step sequelize-models-include
title: Sequelize models, associations, include, Op
kind: code
lang: javascript
check: lib
minutes: 6

### concept
Sequelize is the **oldest** popular Node ORM (JavaScript first, TS support added later). You still see it in many older Express and NestJS projects.

## Models (from `src/orms/sequelize-models.js`)

```js
const User = sequelize.define('User', {
  email: { type: DataTypes.STRING, allowNull: false, unique: true, validate: { isEmail: true } },
  name:  { type: DataTypes.STRING, allowNull: false },
  city:  DataTypes.STRING,
}, { tableName: 'users', underscored: true, timestamps: false });
// or: class User extends Model {} ; User.init({...}, { sequelize })
```

- `underscored: true` maps `authorId` in code to the `author_id` column.
- By default Sequelize adds `createdAt` / `updatedAt` (`timestamps: true`). We turned it off.

## Associations (always in pairs)

```js
User.hasOne(Profile,  { foreignKey: 'userId', as: 'profile' });   // FK is on Profile
Profile.belongsTo(User, { foreignKey: 'userId', as: 'user' });     // FK is on THIS model
User.hasMany(Post,    { foreignKey: 'authorId', as: 'posts' });
Post.belongsTo(User,  { foreignKey: 'authorId', as: 'author' });
Post.belongsToMany(Tag, { through: PostTag, foreignKey: 'postId', otherKey: 'tagId', as: 'tags' });
Tag.belongsToMany(Post, { through: PostTag, foreignKey: 'tagId', otherKey: 'postId', as: 'posts' });
```

Rule: **belongsTo** = "the foreign key is on me". **hasOne / hasMany** = "the foreign key is on the other model".

## Querying

```js
await User.findAll({
  where: { city: { [Op.in]: ['Pune', 'Delhi'] }, balance: { [Op.gte]: 100 } },
  attributes: ['id', 'name'],                      // SELECT only these
  include: [{
    model: Post, as: 'posts',                       // "as" must match the association
    where: { published: true },                     // makes the include REQUIRED (INNER JOIN)
    attributes: ['title'],
    include: [{ model: Tag, as: 'tags', attributes: ['name'], through: { attributes: [] } }],
  }],
  order: [['name', 'ASC']],
});
await User.findByPk(1);
await User.findOne({ where: { email } });
await Post.count({ where: { published: true } });
```

- Operators: `Op.eq, Op.ne, Op.gt, Op.gte, Op.lt, Op.in, Op.like, Op.or, Op.and`.
- A `where` inside an `include` turns the LEFT JOIN into an **INNER JOIN** (`required: true`). Add `required: false` to keep parents without matches.
- **belongsToMany** results also carry the join-table row (here `PostTag: { postId, tagId }`). Remove it with `through: { attributes: [] }`.
- Results are **model instances** (with `save()`, `update()` …). `instance.toJSON()` or the option `raw: true` gives plain objects. `raw: true` is faster but flattens includes into keys like `"posts.title"`.

### interview
In Sequelize I define models with define or Model.init, and associations in pairs: belongsTo puts the foreign key on the source, hasOne and hasMany put it on the target, belongsToMany uses a through table. I load relations with include and the alias, filter with Op operators, and I know that a where inside an include makes it an inner join.

### task
Return users from **Pune or Delhi** who have **at least one published post**. For each user return `name` and their **published** `posts` (only `title`), and each post's `tags` (only `name`, **no** `PostTag` join data). Order users by name.

Expected shape: `[{ id, name, posts: [{ title, tags: [{ name }] }] }, ...]`

Zoya (Delhi) must **not** appear: she has no posts.


Your code is the body of an async function on a fresh copy of the sample database. It can use: `sequelize, models, Op, DataTypes, User, Profile, Post, Tag, PostTag, Comment`. `return` the value the task asks for.

### hints
1. `where: { city: { [Op.in]: ["Pune", "Delhi"] } }` on User, `where: { published: true }` inside the Post include, and a nested `include: [{ model: Tag, as: "tags", attributes: ["name"], through: { attributes: [] } }]`.

## step sequelize-transactions
title: Sequelize transactions, raw results, validation
kind: code
lang: javascript
check: lib
minutes: 6

### concept
## Managed transactions

```js
await sequelize.transaction(async (t) => {
  const u = await User.create({ email, name, city }, { transaction: t });
  await Profile.create({ bio: 'Hi', userId: u.id }, { transaction: t });
});   // no error -> COMMIT.  error thrown -> ROLLBACK (and the error is re-thrown)
```

> **The classic bug:** you must pass `{ transaction: t }` to **every** query. A query without it runs **outside** the transaction and is not rolled back. (Sequelize can pass it for you with CLS: `Sequelize.useCLS(namespace)`.)

There are also **unmanaged** transactions: `const t = await sequelize.transaction(); … await t.commit()` / `await t.rollback()` in a try/catch.

## Errors you should know

| Error name | When |
|---|---|
| `SequelizeValidationError` | A model `validate` rule failed (e.g. `isEmail`). Checked in JS, **before** SQL. |
| `SequelizeUniqueConstraintError` | The DB rejected a duplicate (unique index). |
| `SequelizeForeignKeyConstraintError` | FK points to a missing row. |

## Instances vs raw

```js
const u = await User.findByPk(1);          // instance
u.name = 'Asha K'; await u.save();         // UPDATE ... (only changed fields)
u.toJSON();                                // plain object

await User.findAll({ raw: true });         // plain objects, faster, no save()
```

Other useful calls: `findOrCreate`, `bulkCreate`, `upsert`, `increment`, `destroy` (delete; with `paranoid: true` it is a soft delete).

### interview
I use managed transactions: sequelize.transaction with a callback. If it throws, Sequelize rolls back. I pass { transaction: t } to every query, or enable CLS. I also know the difference between ValidationError, which is checked in JavaScript, and UniqueConstraintError, which comes from the database.

### task
1. In **one** transaction, create user **Neha** (`neha@example.com`, city Pune) **and** her profile (bio `"New here"`).
2. In **another** transaction, create **Om** (`om@example.com`, Delhi) and then a user with the **duplicate** email `asha@example.com`. The second create fails, so **Om must not be saved** either. Catch the error and keep its `name`.
3. Read the Pune users' names with `raw: true`, ordered by id.

Return `{ failed, puneNames }`. `failed` is the error name.


Your code is the body of an async function on a fresh copy of the sample database. It can use: `sequelize, models, Op, DataTypes, User, Profile, Post, Tag, PostTag, Comment`. `return` the value the task asks for.

### hints
1. Two `await sequelize.transaction(async (t) => { ... })` blocks; every `create` gets `{ transaction: t }` as the second argument. Then `User.findAll({ where: { city: "Pune" }, attributes: ["name"], raw: true, order: [["id", "ASC"]] })`.
