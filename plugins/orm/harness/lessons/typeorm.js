// TypeORM lessons. In lesson text, ~ is turned into a backtick.
import { basics, wantArray, show, same, pick } from './helpers.js';

const md = (s) => s.replace(/~/g, '`');
const G = 'TypeORM';

export default [
  {
    id: 'typeorm-entities-find',
    orm: 'typeorm',
    group: G,
    title: 'TypeORM entities (decorators) + repository find',
    body: md(`
TypeORM is the "classic" ORM for TypeScript and the default in many **NestJS** projects. A table is a **class** with **decorators**. One class = one **entity**.

## Entities (from ~src/orms/typeorm-entities.ts~)

~~~ts
@Entity('users')                              // table name
export class User {
  @PrimaryGeneratedColumn() id: number;
  @Column('text', { unique: true }) email: string;
  @Column('text') name: string;
  @Column('integer', { default: 0 }) balance: number;
  @OneToOne(() => Profile, (p) => p.user) profile: Profile;
  @OneToMany(() => Post, (p) => p.author) posts: Post[];
}

@Entity('posts')
export class Post {
  @PrimaryGeneratedColumn() id: number;
  @Column('text') title: string;
  @Column('boolean', { default: false }) published: boolean;
  @Column('integer', { name: 'author_id' }) authorId: number;   // snake_case column

  @ManyToOne(() => User, (u) => u.posts, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'author_id' })        // the side WITH the foreign key
  author: User;

  @ManyToMany(() => Tag, (t) => t.posts)
  @JoinTable({ name: 'post_tags' })         // only ONE side gets @JoinTable
  tags: Tag[];
}
~~~

Key rules:
- ~@ManyToOne~ is the side that **owns the foreign key**. ~@OneToMany~ is the inverse side and needs a ~@ManyToOne~ on the other entity.
- ~@OneToOne~ needs ~@JoinColumn~ on **one** side (the owner).
- ~@ManyToMany~ needs ~@JoinTable~ on **one** side.
- **Why ~@Column('text')~?** With ~tsc~ + ~emitDecoratorMetadata: true~, TypeORM reads the TS type and ~@Column() name: string~ is enough. Our playground compiles with esbuild, which does not emit that metadata, so we write the type.

## Repository API

~~~js
const repo = dataSource.getRepository(Post);   // in NestJS: @InjectRepository(Post)

await repo.find({
  where: { published: true, views: MoreThan(100) },   // AND
  order: { views: 'DESC' },
  take: 3, skip: 0,                                    // LIMIT / OFFSET
  select: { id: true, title: true },
  relations: { author: true, tags: true },             // load relations (JOIN)
});
await repo.findOneBy({ id: 1 });             // null if not found
await repo.findOne({ where: { email }, relations: { profile: true } });
await repo.find({ where: [{ city: 'Pune' }, { city: 'Delhi' }] });   // array = OR
~~~

Operators: ~MoreThan, LessThan, In, Like, Not, IsNull, Between~. Write: ~repo.save(entity)~ (insert or update), ~repo.update(id, data)~, ~repo.delete(id)~.
`),
    say: md(`"In TypeORM an entity is a class with decorators like @Entity, @Column and @ManyToOne. I use the repository pattern: getRepository(Post).find with where, order, take, select and relations. In NestJS I inject it with @InjectRepository. The ManyToOne side owns the foreign key."`),
    task: md(`
Use the repositories to return ~{ top, ravi }~:

1. ~top~: the **3** published posts with **more than 100 views**, most viewed first. Select only ~id~, ~title~, ~views~.
2. ~ravi~: the user with email **ravi@example.com**, with his ~profile~ and ~posts~ relations loaded.
`),
    starter: `const postRepo = dataSource.getRepository(Post);
const userRepo = dataSource.getRepository(User);

// TODO 1: add where (published + MoreThan(100)), order, take and select
const top = await postRepo.find();

// TODO 2: findOne by email, with relations profile and posts
const ravi = null;

return { top, ravi };
`,
    solution: `const postRepo = dataSource.getRepository(Post);
const userRepo = dataSource.getRepository(User);

const top = await postRepo.find({
  where: { published: true, views: MoreThan(100) },
  order: { views: 'DESC' },
  take: 3,
  select: { id: true, title: true, views: true },
});

const ravi = await userRepo.findOne({
  where: { email: 'ravi@example.com' },
  relations: { profile: true, posts: true },
});

return { top, ravi };
`,
    hint: md('~postRepo.find({ where: { published: true, views: MoreThan(100) }, order: { views: "DESC" }, take: 3, select: { id: true, title: true, views: true } })~ and ~userRepo.findOne({ where: { email: "ravi@example.com" }, relations: { profile: true, posts: true } })~.'),
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      const { top, ravi } = ctx.result;
      if (!Array.isArray(top)) return 'top should be an array of posts.';
      if (top.length !== 3) return `top should have 3 posts, got ${top.length}. Use where (published, MoreThan(100)) and take: 3.`;
      const keys = Object.keys(top[0]).sort().join(',');
      if (keys !== 'id,title,views') return `Each post in top should have only id, title, views. Yours has: ${keys}. Use the select option.`;
      const want = ['SQL joins explained', 'NestJS tips', 'React hooks'];
      if (!same(pick(top, 'title'), want)) return `top should be ${show(want)}, got ${show(pick(top, 'title'))}. Order by views DESC.`;
      if (!ravi) return 'ravi is empty. Use userRepo.findOne({ where: { email: ... }, relations: ... }).';
      if (ravi.name !== 'Ravi') return `ravi should be the user Ravi, got ${show(ravi)}.`;
      if (!ravi.profile || !ravi.profile.bio) return 'ravi.profile is missing. Add relations: { profile: true }.';
      if (!Array.isArray(ravi.posts) || ravi.posts.length !== 2) return `ravi.posts should have 2 posts, got ${show(ravi.posts)}. Add relations: { posts: true }.`;
    },
    success: 'Correct! Look at the SQL: the relations became LEFT JOINs. findOne + relations sends 2 queries: first SELECT DISTINCT to find the id (because of the LIMIT with joins), then the real query with the joins.',
  },

  {
    id: 'typeorm-query-builder',
    orm: 'typeorm',
    group: G,
    title: 'TypeORM QueryBuilder: joins, groupBy, getRawMany',
    body: md(`
~find()~ is fine for simple queries. For **joins with conditions, GROUP BY, sub-queries** you use the **QueryBuilder**. It is closer to SQL.

~~~js
const rows = await dataSource.getRepository(Post)
  .createQueryBuilder('p')                     // 'p' is the alias for posts
  .leftJoinAndSelect('p.author', 'a')          // join + load into p.author
  .where('p.published = :pub', { pub: true })  // :pub is a SAFE parameter
  .andWhere('a.city IN (:...cities)', { cities: ['Pune', 'Delhi'] })
  .orderBy('p.views', 'DESC')
  .take(5)
  .getMany();                                  // -> Post entities
~~~

## getMany vs getRawMany

| Method | Returns | Use for |
|---|---|---|
| ~getMany()~ / ~getOne()~ | Entity objects (nested, typed) | Normal loading |
| ~getRawMany()~ / ~getRawOne()~ | Plain rows with your aliases | Aggregates: COUNT, SUM, GROUP BY |
| ~getCount()~ | number | Counting |
| ~getManyAndCount()~ | [rows, total] | Pagination |

- ~leftJoin('u.posts', 'p')~ joins but does **not** load ~p~ into the entity. ~leftJoinAndSelect~ joins **and** loads.
- For aggregates: ~.select('u.name', 'name').addSelect('COUNT(p.id)', 'postCount').groupBy('u.id')~, then ~getRawMany()~.

> **Security:** always use parameters (~:name~). Never build the string with user input like ~"name = '" + input + "'"~. That is SQL injection.
`),
    say: md(`"For complex queries in TypeORM I use createQueryBuilder: leftJoinAndSelect to load relations, where with named parameters to stay safe from SQL injection, and getRawMany when I select aggregates like COUNT or SUM with groupBy."`),
    task: md(`
With the QueryBuilder, return a report of **every** user (also users with no posts):

~[{ name, postCount, totalViews }, ...]~ sorted by ~totalViews~, highest first.

- ~postCount~ = number of posts (~COUNT(p.id)~)
- ~totalViews~ = sum of views, **0** when the user has no posts (~COALESCE(SUM(p.views), 0)~)
`),
    starter: `return dataSource.getRepository(User)
  .createQueryBuilder('u')
  // TODO: LEFT JOIN the posts (u.posts) as 'p'
  .select('u.name', 'name')
  // TODO: addSelect COUNT(p.id) as postCount and COALESCE(SUM(p.views), 0) as totalViews
  // TODO: groupBy u.id and order by totalViews DESC
  .getRawMany();
`,
    solution: `return dataSource.getRepository(User)
  .createQueryBuilder('u')
  .leftJoin('u.posts', 'p')
  .select('u.name', 'name')
  .addSelect('COUNT(p.id)', 'postCount')
  .addSelect('COALESCE(SUM(p.views), 0)', 'totalViews')
  .groupBy('u.id')
  .orderBy('totalViews', 'DESC')
  .getRawMany();
`,
    hint: md('~.leftJoin("u.posts", "p")~, ~.addSelect("COUNT(p.id)", "postCount")~, ~.addSelect("COALESCE(SUM(p.views), 0)", "totalViews")~, ~.groupBy("u.id")~, ~.orderBy("totalViews", "DESC")~.'),
    check(ctx) {
      const b = wantArray(ctx); if (b) return b;
      const r = ctx.result.map((x) => ({ name: x.name, postCount: Number(x.postCount), totalViews: Number(x.totalViews) }));
      if (r.length !== 5) return `Expected 5 users, got ${r.length}. Use leftJoin (not innerJoin) so Zoya (no posts) is included, and groupBy u.id.`;
      if (ctx.result[0].postCount === undefined || ctx.result[0].totalViews === undefined) return `Each row needs postCount and totalViews. First row: ${show(ctx.result[0])}.`;
      const want = [
        { name: 'Asha', postCount: 3, totalViews: 420 },
        { name: 'Ravi', postCount: 2, totalViews: 280 },
        { name: 'Meera', postCount: 2, totalViews: 155 },
        { name: 'Kiran', postCount: 1, totalViews: 60 },
        { name: 'Zoya', postCount: 0, totalViews: 0 },
      ];
      if (!same(r, want)) return `Expected ${show(want)}, got ${show(r)}.`;
    },
    success: 'Correct! getRawMany gives plain rows with your aliases. Zoya shows 0 thanks to LEFT JOIN + COALESCE.',
  },

  {
    id: 'typeorm-relations-transactions',
    orm: 'typeorm',
    group: G,
    title: 'TypeORM relations (eager/lazy, N+1) + transactions',
    body: md(`
## Loading relations: 4 ways

| Way | How | Notes |
|---|---|---|
| ~relations~ option | ~find({ relations: { posts: true } })~ | Explicit. Best default. |
| QueryBuilder | ~leftJoinAndSelect('u.posts', 'p')~ | Full control |
| **eager** | ~@OneToMany(..., { eager: true })~ | Always loaded by ~find*~. Easy to over-fetch. Not used by QueryBuilder. |
| **lazy** | ~posts: Promise<Post[]>~ then ~await user.posts~ | Loads on access → easy **N+1**. |

Our entities set **neither** eager nor lazy, so nothing loads unless you ask.

**N+1 in TypeORM:**

~~~js
const users = await userRepo.find();                       // 1 query
for (const u of users) {
  u.posts = await postRepo.findBy({ authorId: u.id });     // + N queries  ❌
}
// Fix: one query with a JOIN
await userRepo.find({ relations: { posts: true } });       // ✅
// or: postRepo.findBy({ authorId: In(userIds) }) and group in JS
~~~

## Transactions

All queries inside the callback use **one** transaction. If the callback **throws**, TypeORM sends ~ROLLBACK~. Otherwise ~COMMIT~.

~~~js
await dataSource.transaction(async (manager) => {
  // use "manager", NOT the normal repositories!
  await manager.decrement(User, { id: 1 }, 'balance', 100);
  await manager.increment(User, { id: 2 }, 'balance', 100);
  const from = await manager.findOneBy(User, { id: 1 });
  if (from.balance < 0) throw new Error('Not enough money');  // -> ROLLBACK
});
~~~

> **Common bug:** using ~dataSource.getRepository(User)~ inside the callback. That query runs **outside** the transaction and is not rolled back. Use ~manager~ (or ~manager.getRepository(User)~).

There is also the manual way, ~queryRunner.startTransaction() / commitTransaction() / rollbackTransaction()~, when you need more control.
`),
    say: md(`"Eager relations are always loaded by find; lazy relations are promises loaded on access, which can cause N+1. I prefer explicit relations or leftJoinAndSelect. For transactions I use dataSource.transaction with the entity manager it gives me; if the callback throws, everything rolls back."`),
    task: md(`
Write a ~transfer(fromEmail, toEmail, amount)~ helper. It must:
- take ~amount~ from one user's ~balance~ and add it to the other,
- **throw** if the sender's balance would go below 0,
- be **all or nothing** (use ~dataSource.transaction~ and the ~manager~).

Then do two transfers:
1. Asha → Zoya, 100 (Asha has 500: OK)
2. Kiran → Zoya, 150 (Kiran has only 100: must fail and change **nothing**)

Return ~{ first: 'ok', second: 'rolled back' }~. The check reads the real balances afterwards.
`),
    starter: `async function transfer(fromEmail, toEmail, amount) {
  // TODO: wrap this in dataSource.transaction(async (manager) => { ... })
  // and use manager instead of the repository.
  const repo = dataSource.getRepository(User);
  await repo.decrement({ email: fromEmail }, 'balance', amount);
  await repo.increment({ email: toEmail }, 'balance', amount);
  const from = await repo.findOneBy({ email: fromEmail });
  if (from.balance < 0) throw new Error('Not enough money');
}

const out = {};
await transfer('asha@example.com', 'zoya@example.com', 100);
out.first = 'ok';
try {
  await transfer('kiran@example.com', 'zoya@example.com', 150);
  out.second = 'ok';
} catch (e) {
  out.second = 'rolled back';
}
return out;
`,
    solution: `async function transfer(fromEmail, toEmail, amount) {
  await dataSource.transaction(async (manager) => {
    await manager.decrement(User, { email: fromEmail }, 'balance', amount);
    await manager.increment(User, { email: toEmail }, 'balance', amount);
    const from = await manager.findOneBy(User, { email: fromEmail });
    if (from.balance < 0) throw new Error('Not enough money'); // -> ROLLBACK
  });
}

const out = {};
await transfer('asha@example.com', 'zoya@example.com', 100);
out.first = 'ok';
try {
  await transfer('kiran@example.com', 'zoya@example.com', 150);
  out.second = 'ok';
} catch (e) {
  out.second = 'rolled back';
}
return out;
`,
    hint: md('Put the three queries inside ~await dataSource.transaction(async (manager) => { ... })~ and call ~manager.decrement(User, { email: fromEmail }, "balance", amount)~, ~manager.increment(...)~ and ~manager.findOneBy(User, {...})~.'),
    async after({ dataSource, User }) {
      const rows = await dataSource.getRepository(User).find({ order: { id: 'ASC' } });
      return Object.fromEntries(rows.map((u) => [u.name, u.balance]));
    },
    check(ctx) {
      const b = basics(ctx); if (b) return b;
      if (ctx.result.first !== 'ok' || ctx.result.second !== 'rolled back') return `Expected { first: 'ok', second: 'rolled back' }, got ${show(ctx.result)}.`;
      const bal = ctx.after || {};
      if (bal.Kiran !== 100 || bal.Zoya !== 100 || bal.Asha !== 400) {
        return `The balances in the database are wrong: Asha ${bal.Asha}, Kiran ${bal.Kiran}, Zoya ${bal.Zoya}. Expected Asha 400, Kiran 100, Zoya 100. The failed transfer was NOT rolled back. Use dataSource.transaction and the manager.`;
      }
      if (!ctx.queries.some((q) => /ROLLBACK/i.test(q))) return 'No ROLLBACK was sent. Throw inside dataSource.transaction so TypeORM rolls back.';
    },
    success: 'All or nothing! Look at the SQL panel: BEGIN TRANSACTION … ROLLBACK for the second transfer.',
  },

  {
    id: 'typeorm-migrations-nest',
    orm: 'typeorm',
    group: G,
    title: 'TypeORM migrations + NestJS TypeOrmModule',
    readOnly: true,
    body: md(`
## synchronize: true — why it is dangerous

~~~ts
new DataSource({ type: 'postgres', url, entities: [User, Post], synchronize: true });
~~~

~synchronize: true~ changes the tables to match your entities **on every app start**. If you rename a column, TypeORM may **drop** the old column and create a new one → **data loss**. Use it only for local dev or tests. In production: ~synchronize: false~ + **migrations**.

## Migrations

~~~bash
# compare entities with the DB, write a migration class
npx typeorm migration:generate src/migrations/AddBio -d src/data-source.ts
# an empty migration you fill by hand
npx typeorm migration:create src/migrations/SeedRoles
# apply pending migrations (CI / deploy)
npx typeorm migration:run -d src/data-source.ts
# undo the last one
npx typeorm migration:revert -d src/data-source.ts
~~~

A migration is a class with ~up~ and ~down~:

~~~ts
export class AddBio1712345678901 implements MigrationInterface {
  async up(q: QueryRunner) { await q.query('ALTER TABLE "users" ADD "bio" text'); }
  async down(q: QueryRunner) { await q.query('ALTER TABLE "users" DROP COLUMN "bio"'); }
}
~~~

TypeORM stores the applied ones in the ~migrations~ table. Unlike Prisma, TypeORM migrations have a **down** method.

## NestJS

~~~ts
// app.module.ts
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        type: 'postgres',
        url: cfg.get('DATABASE_URL'),
        autoLoadEntities: true,
        synchronize: false,           // migrations in prod
      }),
    }),
    UsersModule,
  ],
})
export class AppModule {}

// users.module.ts
@Module({
  imports: [TypeOrmModule.forFeature([User])],   // registers Repository<User>
  providers: [UsersService],
})
export class UsersModule {}

// users.service.ts
@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}
  findAll() { return this.users.find({ relations: { posts: true } }); }
}
~~~

- ~forRoot~ / ~forRootAsync~: the connection, once, in the root module.
- ~forFeature([Entity])~: makes ~Repository<Entity>~ injectable in that module.
- Transactions in Nest: inject ~DataSource~ and call ~this.dataSource.transaction(...)~.

The demo reads TypeORM's **metadata**: what it knows about each entity (built from the decorators).
`),
    say: md(`"In production I never use synchronize: true, because it can drop columns. I generate migrations with migration:generate, review and commit them, and run migration:run on deploy. In NestJS, TypeOrmModule.forRootAsync sets up the connection, forFeature registers repositories, and I inject them with @InjectRepository."`),
    starter: `// Demo: what TypeORM learned from the decorators (entity -> table, columns, relations)
const entities = dataSource.entityMetadatas.map((m) => ({
  entity: m.name,
  table: m.tableName,
  columns: m.columns.map((c) => c.propertyName + ' -> ' + c.databaseName),
  relations: m.relations.map((r) => r.propertyName + ' (' + r.relationType + ')'),
}));

// The tables that really exist in the SQLite file
const tables = await dataSource.query("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");

return { entities, tables: tables.map((t) => t.name) };
`,
  },
];
