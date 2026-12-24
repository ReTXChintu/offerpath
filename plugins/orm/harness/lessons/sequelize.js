// Sequelize lessons. In lesson text, ~ is turned into a backtick.
import { basics, wantArray, show, same, pick, sorted } from './helpers.js';

const md = (s) => s.replace(/~/g, '`');
const G = 'Sequelize';

export default [
  {
    id: 'sequelize-models-include',
    orm: 'sequelize',
    group: G,
    title: 'Sequelize models, associations, include, Op',
    body: md(`
Sequelize is the **oldest** popular Node ORM (JavaScript first, TS support added later). You still see it in many older Express and NestJS projects.

## Models (from ~src/orms/sequelize-models.js~)

~~~js
const User = sequelize.define('User', {
  email: { type: DataTypes.STRING, allowNull: false, unique: true, validate: { isEmail: true } },
  name:  { type: DataTypes.STRING, allowNull: false },
  city:  DataTypes.STRING,
}, { tableName: 'users', underscored: true, timestamps: false });
// or: class User extends Model {} ; User.init({...}, { sequelize })
~~~

- ~underscored: true~ maps ~authorId~ in code to the ~author_id~ column.
- By default Sequelize adds ~createdAt~ / ~updatedAt~ (~timestamps: true~). We turned it off.

## Associations (always in pairs)

~~~js
User.hasOne(Profile,  { foreignKey: 'userId', as: 'profile' });   // FK is on Profile
Profile.belongsTo(User, { foreignKey: 'userId', as: 'user' });     // FK is on THIS model
User.hasMany(Post,    { foreignKey: 'authorId', as: 'posts' });
Post.belongsTo(User,  { foreignKey: 'authorId', as: 'author' });
Post.belongsToMany(Tag, { through: PostTag, foreignKey: 'postId', otherKey: 'tagId', as: 'tags' });
Tag.belongsToMany(Post, { through: PostTag, foreignKey: 'tagId', otherKey: 'postId', as: 'posts' });
~~~

Rule: **belongsTo** = "the foreign key is on me". **hasOne / hasMany** = "the foreign key is on the other model".

## Querying

~~~js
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
~~~

- Operators: ~Op.eq, Op.ne, Op.gt, Op.gte, Op.lt, Op.in, Op.like, Op.or, Op.and~.
- A ~where~ inside an ~include~ turns the LEFT JOIN into an **INNER JOIN** (~required: true~). Add ~required: false~ to keep parents without matches.
- **belongsToMany** results also carry the join-table row (here ~PostTag: { postId, tagId }~). Remove it with ~through: { attributes: [] }~.
- Results are **model instances** (with ~save()~, ~update()~ …). ~instance.toJSON()~ or the option ~raw: true~ gives plain objects. ~raw: true~ is faster but flattens includes into keys like ~"posts.title"~.
`),
    say: md(`"In Sequelize I define models with define or Model.init, and associations in pairs: belongsTo puts the foreign key on the source, hasOne and hasMany put it on the target, belongsToMany uses a through table. I load relations with include and the alias, filter with Op operators, and I know that a where inside an include makes it an inner join."`),
    task: md(`
Return users from **Pune or Delhi** who have **at least one published post**. For each user return ~name~ and their **published** ~posts~ (only ~title~), and each post's ~tags~ (only ~name~, **no** ~PostTag~ join data). Order users by name.

Expected shape: ~[{ id, name, posts: [{ title, tags: [{ name }] }] }, ...]~

Zoya (Delhi) must **not** appear: she has no posts.
`),
    starter: `const users = await User.findAll({
  // TODO 1: where city is in ['Pune', 'Delhi'] (use Op.in)
  attributes: ['id', 'name'],
  include: [{
    model: Post, as: 'posts',
    attributes: ['title'],
    // TODO 2: only published posts
    // TODO 3: include the tags (as 'tags'), only the name, and hide the join table
  }],
  order: [['name', 'ASC']],
});
return users;
`,
    solution: `const users = await User.findAll({
  where: { city: { [Op.in]: ['Pune', 'Delhi'] } },
  attributes: ['id', 'name'],
  include: [{
    model: Post, as: 'posts',
    attributes: ['title'],
    where: { published: true },
    include: [{ model: Tag, as: 'tags', attributes: ['name'], through: { attributes: [] } }],
  }],
  order: [['name', 'ASC']],
});
return users;
`,
    hint: md('~where: { city: { [Op.in]: ["Pune", "Delhi"] } }~ on User, ~where: { published: true }~ inside the Post include, and a nested ~include: [{ model: Tag, as: "tags", attributes: ["name"], through: { attributes: [] } }]~.'),
    check(ctx) {
      const b = wantArray(ctx); if (b) return b;
      const r = ctx.result;
      const names = pick(r, 'name');
      if (!same(names, ['Asha', 'Kiran', 'Ravi'])) return `Expected users Asha, Kiran, Ravi, got ${show(names)}. Filter city with Op.in, and add where: { published: true } on the posts include (that makes it an INNER JOIN, so Zoya and Meera's drafts drop out).`;
      const asha = r[0];
      const titles = sorted(pick(asha.posts || [], 'title'));
      if (!same(titles, ['Intro to Prisma', 'SQL joins explained'])) return `Asha's posts should be the 2 published ones, got ${show(titles)}. Did you filter posts by published: true?`;
      const intro = asha.posts.find((p) => p.title === 'Intro to Prisma');
      if (!Array.isArray(intro.tags)) return 'Posts have no tags. Add a nested include for Tag with as: "tags".';
      if (!same(sorted(pick(intro.tags, 'name')), ['node', 'prisma', 'sql'])) return `"Intro to Prisma" should have tags node, prisma, sql. Got ${show(intro.tags)}.`;
      if (intro.tags.some((t) => 'PostTag' in t)) return 'Each tag still carries the join-table data (PostTag). Add through: { attributes: [] } to the Tag include.';
      if (Object.keys(intro.tags[0]).join(',') !== 'name') return `Tags should only have name. Got keys: ${Object.keys(intro.tags[0]).join(',')}. Use attributes: ['name'].`;
    },
    success: 'Correct! Sequelize built ONE query with two LEFT/INNER JOINs and turned the flat rows into nested objects.',
  },

  {
    id: 'sequelize-transactions',
    orm: 'sequelize',
    group: G,
    title: 'Sequelize transactions, raw results, validation',
    body: md(`
## Managed transactions

~~~js
await sequelize.transaction(async (t) => {
  const u = await User.create({ email, name, city }, { transaction: t });
  await Profile.create({ bio: 'Hi', userId: u.id }, { transaction: t });
});   // no error -> COMMIT.  error thrown -> ROLLBACK (and the error is re-thrown)
~~~

> **The classic bug:** you must pass ~{ transaction: t }~ to **every** query. A query without it runs **outside** the transaction and is not rolled back. (Sequelize can pass it for you with CLS: ~Sequelize.useCLS(namespace)~.)

There are also **unmanaged** transactions: ~const t = await sequelize.transaction(); … await t.commit()~ / ~await t.rollback()~ in a try/catch.

## Errors you should know

| Error name | When |
|---|---|
| ~SequelizeValidationError~ | A model ~validate~ rule failed (e.g. ~isEmail~). Checked in JS, **before** SQL. |
| ~SequelizeUniqueConstraintError~ | The DB rejected a duplicate (unique index). |
| ~SequelizeForeignKeyConstraintError~ | FK points to a missing row. |

## Instances vs raw

~~~js
const u = await User.findByPk(1);          // instance
u.name = 'Asha K'; await u.save();         // UPDATE ... (only changed fields)
u.toJSON();                                // plain object

await User.findAll({ raw: true });         // plain objects, faster, no save()
~~~

Other useful calls: ~findOrCreate~, ~bulkCreate~, ~upsert~, ~increment~, ~destroy~ (delete; with ~paranoid: true~ it is a soft delete).
`),
    say: md(`"I use managed transactions: sequelize.transaction with a callback. If it throws, Sequelize rolls back. I pass { transaction: t } to every query, or enable CLS. I also know the difference between ValidationError, which is checked in JavaScript, and UniqueConstraintError, which comes from the database."`),
    task: md(`
1. In **one** transaction, create user **Neha** (~neha@example.com~, city Pune) **and** her profile (bio ~"New here"~).
2. In **another** transaction, create **Om** (~om@example.com~, Delhi) and then a user with the **duplicate** email ~asha@example.com~. The second create fails, so **Om must not be saved** either. Catch the error and keep its ~name~.
3. Read the Pune users' names with ~raw: true~, ordered by id.

Return ~{ failed, puneNames }~. ~failed~ is the error name.
`),
    starter: `// 1. Neha + profile
// TODO: wrap in sequelize.transaction(async (t) => ...) and pass { transaction: t }
const neha = await User.create({ email: 'neha@example.com', name: 'Neha', city: 'Pune' });
await Profile.create({ bio: 'New here', userId: neha.id });

// 2. Om + duplicate Asha -> all or nothing
let failed = null;
try {
  // TODO: put both creates in ONE transaction
  await User.create({ email: 'om@example.com', name: 'Om', city: 'Delhi' });
  await User.create({ email: 'asha@example.com', name: 'Asha 2', city: 'Pune' });
} catch (e) {
  failed = e.name;
}

// 3. TODO: findAll Pune users, attributes ['name'], raw: true, order by id
const puneNames = [];
return { failed, puneNames };
`,
    solution: `await sequelize.transaction(async (t) => {
  const neha = await User.create({ email: 'neha@example.com', name: 'Neha', city: 'Pune' }, { transaction: t });
  await Profile.create({ bio: 'New here', userId: neha.id }, { transaction: t });
});

let failed = null;
try {
  await sequelize.transaction(async (t) => {
    await User.create({ email: 'om@example.com', name: 'Om', city: 'Delhi' }, { transaction: t });
    await User.create({ email: 'asha@example.com', name: 'Asha 2', city: 'Pune' }, { transaction: t });
  });
} catch (e) {
  failed = e.name; // SequelizeUniqueConstraintError
}

const rows = await User.findAll({ where: { city: 'Pune' }, attributes: ['name'], raw: true, order: [['id', 'ASC']] });
return { failed, puneNames: rows.map((r) => r.name) };
`,
    hint: md('Two ~await sequelize.transaction(async (t) => { ... })~ blocks; every ~create~ gets ~{ transaction: t }~ as the second argument. Then ~User.findAll({ where: { city: "Pune" }, attributes: ["name"], raw: true, order: [["id", "ASC"]] })~.'),
    async after({ User, Profile }) {
      const users = await User.findAll({ include: [{ model: Profile, as: 'profile' }], order: [['id', 'ASC']] });
      return users.map((u) => ({ name: u.name, bio: u.profile ? u.profile.bio : null }));
    },
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      const { failed, puneNames } = ctx.result;
      if (failed !== 'SequelizeUniqueConstraintError') return `failed should be 'SequelizeUniqueConstraintError' (the duplicate email), got ${show(failed)}.`;
      const users = ctx.after || [];
      const names = pick(users, 'name');
      if (names.includes('Om')) return 'Om was saved, but his transaction failed. Put both creates in ONE sequelize.transaction and pass { transaction: t } to each.';
      const neha = users.find((u) => u.name === 'Neha');
      if (!neha) return 'Neha is not in the database.';
      if (neha.bio !== 'New here') return 'Neha has no profile with bio "New here".';
      if (!/transaction:\s*t/.test(ctx.code) || !/sequelize\.transaction/.test(ctx.code)) return 'Use sequelize.transaction(async (t) => ...) and pass { transaction: t } to the queries.';
      if (!same(puneNames, ['Asha', 'Kiran', 'Neha'])) return `puneNames should be ["Asha","Kiran","Neha"], got ${show(puneNames)}. Use findAll with where city Pune, raw: true, order by id.`;
      if (!ctx.queries.some((q) => /ROLLBACK/i.test(q))) return 'No ROLLBACK was sent. The second transaction should fail and roll back.';
    },
    success: 'All or nothing! In the SQL panel you can see BEGIN … COMMIT for Neha and BEGIN … ROLLBACK for Om.',
  },
];
