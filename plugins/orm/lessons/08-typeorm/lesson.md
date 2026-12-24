---
id: typeorm
title: TypeORM
order: 8
minutes: 22
interviewWeight: 2
topics: [orm, typeorm]
---

## step typeorm-entities-find
title: TypeORM entities (decorators) + repository find
kind: code
lang: javascript
check: lib
minutes: 6

### concept
TypeORM is the "classic" ORM for TypeScript and the default in many **NestJS** projects. A table is a **class** with **decorators**. One class = one **entity**.

## Entities (from `src/orms/typeorm-entities.ts`)

```ts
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
```

Key rules:
- `@ManyToOne` is the side that **owns the foreign key**. `@OneToMany` is the inverse side and needs a `@ManyToOne` on the other entity.
- `@OneToOne` needs `@JoinColumn` on **one** side (the owner).
- `@ManyToMany` needs `@JoinTable` on **one** side.
- **Why `@Column('text')`?** With `tsc` + `emitDecoratorMetadata: true`, TypeORM reads the TS type and `@Column() name: string` is enough. Our playground compiles with esbuild, which does not emit that metadata, so we write the type.

## Repository API

```js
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
```

Operators: `MoreThan, LessThan, In, Like, Not, IsNull, Between`. Write: `repo.save(entity)` (insert or update), `repo.update(id, data)`, `repo.delete(id)`.

### interview
In TypeORM an entity is a class with decorators like @Entity, @Column and @ManyToOne. I use the repository pattern: getRepository(Post).find with where, order, take, select and relations. In NestJS I inject it with @InjectRepository. The ManyToOne side owns the foreign key.

### task
Use the repositories to return `{ top, ravi }`:

1. `top`: the **3** published posts with **more than 100 views**, most viewed first. Select only `id`, `title`, `views`.
2. `ravi`: the user with email **ravi@example.com**, with his `profile` and `posts` relations loaded.


Your code is the body of an async function on a fresh copy of the sample database. It can use: `dataSource, User, Profile, Post, Tag, Comment, In, Like, MoreThan, MoreThanOrEqual, LessThan, Not, IsNull, Between`. `return` the value the task asks for.

### hints
1. `postRepo.find({ where: { published: true, views: MoreThan(100) }, order: { views: "DESC" }, take: 3, select: { id: true, title: true, views: true } })` and `userRepo.findOne({ where: { email: "ravi@example.com" }, relations: { profile: true, posts: true } })`.

## step typeorm-query-builder
title: TypeORM QueryBuilder: joins, groupBy, getRawMany
kind: code
lang: javascript
check: lib
minutes: 6

### concept
`find()` is fine for simple queries. For **joins with conditions, GROUP BY, sub-queries** you use the **QueryBuilder**. It is closer to SQL.

```js
const rows = await dataSource.getRepository(Post)
  .createQueryBuilder('p')                     // 'p' is the alias for posts
  .leftJoinAndSelect('p.author', 'a')          // join + load into p.author
  .where('p.published = :pub', { pub: true })  // :pub is a SAFE parameter
  .andWhere('a.city IN (:...cities)', { cities: ['Pune', 'Delhi'] })
  .orderBy('p.views', 'DESC')
  .take(5)
  .getMany();                                  // -> Post entities
```

## getMany vs getRawMany

| Method | Returns | Use for |
|---|---|---|
| `getMany()` / `getOne()` | Entity objects (nested, typed) | Normal loading |
| `getRawMany()` / `getRawOne()` | Plain rows with your aliases | Aggregates: COUNT, SUM, GROUP BY |
| `getCount()` | number | Counting |
| `getManyAndCount()` | [rows, total] | Pagination |

- `leftJoin('u.posts', 'p')` joins but does **not** load `p` into the entity. `leftJoinAndSelect` joins **and** loads.
- For aggregates: `.select('u.name', 'name').addSelect('COUNT(p.id)', 'postCount').groupBy('u.id')`, then `getRawMany()`.

> **Security:** always use parameters (`:name`). Never build the string with user input like `"name = '" + input + "'"`. That is SQL injection.

### interview
For complex queries in TypeORM I use createQueryBuilder: leftJoinAndSelect to load relations, where with named parameters to stay safe from SQL injection, and getRawMany when I select aggregates like COUNT or SUM with groupBy.

### task
With the QueryBuilder, return a report of **every** user (also users with no posts):

`[{ name, postCount, totalViews }, ...]` sorted by `totalViews`, highest first.

- `postCount` = number of posts (`COUNT(p.id)`)
- `totalViews` = sum of views, **0** when the user has no posts (`COALESCE(SUM(p.views), 0)`)


Your code is the body of an async function on a fresh copy of the sample database. It can use: `dataSource, User, Profile, Post, Tag, Comment, In, Like, MoreThan, MoreThanOrEqual, LessThan, Not, IsNull, Between`. `return` the value the task asks for.

### hints
1. `.leftJoin("u.posts", "p")`, `.addSelect("COUNT(p.id)", "postCount")`, `.addSelect("COALESCE(SUM(p.views), 0)", "totalViews")`, `.groupBy("u.id")`, `.orderBy("totalViews", "DESC")`.

## step typeorm-relations-transactions
title: TypeORM relations (eager/lazy, N+1) + transactions
kind: code
lang: javascript
check: lib
minutes: 6

### concept
## Loading relations: 4 ways

| Way | How | Notes |
|---|---|---|
| `relations` option | `find({ relations: { posts: true } })` | Explicit. Best default. |
| QueryBuilder | `leftJoinAndSelect('u.posts', 'p')` | Full control |
| **eager** | `@OneToMany(..., { eager: true })` | Always loaded by `find*`. Easy to over-fetch. Not used by QueryBuilder. |
| **lazy** | `posts: Promise<Post[]>` then `await user.posts` | Loads on access → easy **N+1**. |

Our entities set **neither** eager nor lazy, so nothing loads unless you ask.

**N+1 in TypeORM:**

```js
const users = await userRepo.find();                       // 1 query
for (const u of users) {
  u.posts = await postRepo.findBy({ authorId: u.id });     // + N queries  ❌
}
// Fix: one query with a JOIN
await userRepo.find({ relations: { posts: true } });       // ✅
// or: postRepo.findBy({ authorId: In(userIds) }) and group in JS
```

## Transactions

All queries inside the callback use **one** transaction. If the callback **throws**, TypeORM sends `ROLLBACK`. Otherwise `COMMIT`.

```js
await dataSource.transaction(async (manager) => {
  // use "manager", NOT the normal repositories!
  await manager.decrement(User, { id: 1 }, 'balance', 100);
  await manager.increment(User, { id: 2 }, 'balance', 100);
  const from = await manager.findOneBy(User, { id: 1 });
  if (from.balance < 0) throw new Error('Not enough money');  // -> ROLLBACK
});
```

> **Common bug:** using `dataSource.getRepository(User)` inside the callback. That query runs **outside** the transaction and is not rolled back. Use `manager` (or `manager.getRepository(User)`).

There is also the manual way, `queryRunner.startTransaction() / commitTransaction() / rollbackTransaction()`, when you need more control.

### interview
Eager relations are always loaded by find; lazy relations are promises loaded on access, which can cause N+1. I prefer explicit relations or leftJoinAndSelect. For transactions I use dataSource.transaction with the entity manager it gives me; if the callback throws, everything rolls back.

### task
Write a `transfer(fromEmail, toEmail, amount)` helper. It must:
- take `amount` from one user's `balance` and add it to the other,
- **throw** if the sender's balance would go below 0,
- be **all or nothing** (use `dataSource.transaction` and the `manager`).

Then do two transfers:
1. Asha → Zoya, 100 (Asha has 500: OK)
2. Kiran → Zoya, 150 (Kiran has only 100: must fail and change **nothing**)

Return `{ first: 'ok', second: 'rolled back' }`. The check reads the real balances afterwards.


Your code is the body of an async function on a fresh copy of the sample database. It can use: `dataSource, User, Profile, Post, Tag, Comment, In, Like, MoreThan, MoreThanOrEqual, LessThan, Not, IsNull, Between`. `return` the value the task asks for.

### hints
1. Put the three queries inside `await dataSource.transaction(async (manager) => { ... })` and call `manager.decrement(User, { email: fromEmail }, "balance", amount)`, `manager.increment(...)` and `manager.findOneBy(User, {...})`.

## step typeorm-migrations-nest
title: TypeORM migrations + NestJS TypeOrmModule
kind: read
minutes: 4

### concept
## synchronize: true — why it is dangerous

```ts
new DataSource({ type: 'postgres', url, entities: [User, Post], synchronize: true });
```

`synchronize: true` changes the tables to match your entities **on every app start**. If you rename a column, TypeORM may **drop** the old column and create a new one → **data loss**. Use it only for local dev or tests. In production: `synchronize: false` + **migrations**.

## Migrations

```bash
# compare entities with the DB, write a migration class
npx typeorm migration:generate src/migrations/AddBio -d src/data-source.ts
# an empty migration you fill by hand
npx typeorm migration:create src/migrations/SeedRoles
# apply pending migrations (CI / deploy)
npx typeorm migration:run -d src/data-source.ts
# undo the last one
npx typeorm migration:revert -d src/data-source.ts
```

A migration is a class with `up` and `down`:

```ts
export class AddBio1712345678901 implements MigrationInterface {
  async up(q: QueryRunner) { await q.query('ALTER TABLE "users" ADD "bio" text'); }
  async down(q: QueryRunner) { await q.query('ALTER TABLE "users" DROP COLUMN "bio"'); }
}
```

TypeORM stores the applied ones in the `migrations` table. Unlike Prisma, TypeORM migrations have a **down** method.

## NestJS

```ts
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
```

- `forRoot` / `forRootAsync`: the connection, once, in the root module.
- `forFeature([Entity])`: makes `Repository<Entity>` injectable in that module.
- Transactions in Nest: inject `DataSource` and call `this.dataSource.transaction(...)`.

The demo reads TypeORM's **metadata**: what it knows about each entity (built from the decorators).


### The demo code

```js
// Demo: what TypeORM learned from the decorators (entity -> table, columns, relations)
const entities = dataSource.entityMetadatas.map((m) => ({
  entity: m.name,
  table: m.tableName,
  columns: m.columns.map((c) => c.propertyName + ' -> ' + c.databaseName),
  relations: m.relations.map((r) => r.propertyName + ' (' + r.relationType + ')'),
}));

// The tables that really exist in the SQLite file
const tables = await dataSource.query("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");

return { entities, tables: tables.map((t) => t.name) };
```

### interview
In production I never use synchronize: true, because it can drop columns. I generate migrations with migration:generate, review and commit them, and run migration:run on deploy. In NestJS, TypeOrmModule.forRootAsync sets up the connection, forFeature registers repositories, and I inject them with @InjectRepository.
