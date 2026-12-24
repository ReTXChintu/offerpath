---
id: prisma-transactions-and-raw-sql
title: Prisma: Transactions & raw SQL
order: 6
minutes: 16
interviewWeight: 3
topics: [orm, prisma]
---

## step prisma-transactions
title: Transactions: $transaction([...]) vs $transaction(async tx => …)
kind: code
lang: javascript
check: lib
minutes: 6

### concept
A **transaction** = a group of writes that is **all or nothing** (ACID: Atomic, Consistent, Isolated, Durable).

## 1. Sequential (array) — independent operations

```js
const [post, count] = await prisma.$transaction([
  prisma.post.create({ data: { title: 'A', authorId: 1 } }),
  prisma.post.count(),
]);
```

The operations run in order, in one transaction. But you **cannot use the result of one in the next** and you cannot add `if` logic.

## 2. Interactive — logic inside the transaction

```js
await prisma.$transaction(async (tx) => {
  const from = await tx.user.update({ where: { id: 1 }, data: { balance: { decrement: 100 } } });
  if (from.balance < 0) throw new Error('Not enough money');   // throw => ROLLBACK
  await tx.user.update({ where: { id: 2 }, data: { balance: { increment: 100 } } });
}, { timeout: 5000, isolationLevel: 'Serializable' });            // options
```

- Use **`tx`**, not `prisma`, inside the callback. Using `prisma` runs **outside** the transaction.
- **Throw** = rollback. Return = commit.
- Keep it **short**: it holds a database connection and locks. No HTTP calls inside. Default timeout 5 s.
- Nested writes (`create` with `posts: { create }`) are already transactional.

## Other ideas to know

- **Optimistic concurrency**: add a `version Int` field; `update({ where: { id, version }, data: { ..., version: { increment: 1 } } })` fails if someone else changed it first.
- **Isolation levels**: ReadUncommitted, ReadCommitted (Postgres default), RepeatableRead, Serializable.

### interview
Prisma has two kinds of transactions. The array form runs independent operations together. The interactive form, $transaction(async tx => …), lets me read, check and write; if I throw, Prisma rolls back. Inside I must use tx, keep it short because it holds a connection, and I can set the timeout and isolation level. For a balance transfer I decrement, check the balance, and throw if it is negative.

### task
Write `transfer(fromId, toId, amount)` with an **interactive transaction**. If the sender's balance goes **below 0**, throw `new Error('Not enough money')` so nothing is saved.

The starter calls it twice: Asha → Ravi 100 (should work) and Kiran → Zoya 500 (Kiran has only 100: must fail and change **nothing**).

The return value must be `['ok', 'failed: Not enough money']`. Balances after: Asha 400, Ravi 400, Kiran 100, Zoya 0.


Your code is the body of an async function on a fresh copy of the sample database. It can use: `prisma, Prisma`. `return` the value the task asks for.

### hints
1. `return prisma.$transaction(async (tx) => { const from = await tx.user.update(...decrement...); if (from.balance < 0) throw new Error('Not enough money'); await tx.user.update(...increment...); })`

## step prisma-raw-sql
title: $queryRaw and SQL injection ($queryRawUnsafe)
kind: code
lang: javascript
check: lib
minutes: 6

### concept
Sometimes the ORM is not enough (complex reports, window functions, CTEs, database features). Prisma has an escape hatch:

```js
// SELECT -> rows
const rows = await prisma.$queryRaw`SELECT * FROM User WHERE city = ${city}`;
// INSERT / UPDATE / DELETE -> number of rows changed
const n = await prisma.$executeRaw`UPDATE Post SET views = 0 WHERE authorId = ${id}`;
```

These are **tagged templates**. Prisma does **not** paste `${city}` into the string. It sends `WHERE city = ?` and the value **separately** (a prepared statement). The database never reads the value as SQL. So it is **safe**.

## The dangerous one

```js
// DON'T: string concatenation
prisma.$queryRawUnsafe(`SELECT * FROM User WHERE city = '${city}'`);
```

If a user sends `city = "Pune' OR '1'='1"`, the SQL becomes:

```sql
SELECT * FROM User WHERE city = 'Pune' OR '1'='1'   -- always true: returns EVERY user
```

That is **SQL injection**. An attacker can read other users' data or even `DROP TABLE`. `$queryRawUnsafe` is only OK with **positional parameters**: `$queryRawUnsafe('... WHERE city = $1', city)` — and **never** for table or column names from users (use a whitelist).

## Building dynamic SQL safely

```js
import { Prisma } from '@prisma/client';
const ids = [1, 2, 3];
await prisma.$queryRaw`SELECT * FROM Post WHERE id IN (${Prisma.join(ids)})`;
const filter = onlyPublished ? Prisma.sql`AND published = 1` : Prisma.empty;
```

Other tips: `COUNT(*)` comes back as **BigInt** in raw queries. Prisma 5.19+ also has **TypedSQL** (`.sql` files → typed functions).

### interview
For raw SQL in Prisma I use $queryRaw and $executeRaw as tagged templates; the interpolated values become bound parameters, so they are safe from SQL injection. $queryRawUnsafe takes a plain string, so if I concatenate user input an attacker can change the query, like ' OR '1'='1. I use Prisma.sql and Prisma.join to build dynamic queries safely, and I never take table or column names from user input.

### task
`findByCity(city)` uses `$queryRawUnsafe` with string concatenation. Run it: the "hacker" input returns **every** user.

Fix `findByCity` with a **safe** `$queryRaw` tagged template. Then:
- `normal` (city `Pune`) = `['Asha', 'Kiran']`
- `hacked` (the evil input) = `[]` (no city has that strange name)


Your code is the body of an async function on a fresh copy of the sample database. It can use: `prisma, Prisma`. `return` the value the task asks for.

### hints
1. Replace the whole `$queryRawUnsafe(...)` call with: `` prisma.$queryRaw`SELECT name FROM User WHERE city = ${city} ORDER BY id` `` — backticks, and no quotes around `${city}`.

## step prisma-nestjs
title: Prisma in NestJS: PrismaService (read-only)
kind: read
minutes: 4

### concept
In NestJS you make **one** PrismaClient for the whole app and share it through dependency injection.

```ts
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
```

## Why one instance?

Each PrismaClient has its own **connection pool** (default size: `num_cpus * 2 + 1`). Many clients = too many DB connections. In **serverless** (Lambda), create the client **outside** the handler and use a pooler (PgBouncer, Prisma Accelerate) and `connection_limit=1`.

## Map Prisma errors to HTTP errors

```ts
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(e: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse();
    const map = { P2002: 409, P2025: 404, P2003: 400 };   // unique, not found, FK
    res.status(map[e.code] ?? 500).json({ code: e.code, message: e.message.split('\n').pop() });
  }
}
```

## Transactions across services

Pass the `tx` client down: `this.prisma.$transaction(async (tx) => { await this.orders.create(tx, dto); await this.stock.reserve(tx, dto); })`. (Libraries like `@nestjs-cls/transactional` do this for you.)

## Testing

Mock `PrismaService` (for example with `jest-mock-extended` `mockDeep<PrismaClient>()`) for unit tests; use a real test database (Docker / Testcontainers) for e2e tests.

## Demo

The demo runs the "duplicate email" case and maps Prisma error `P2002` to an HTTP 409, like the filter above.


### The demo code

```js
// Simulate a NestJS service method + exception filter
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
```

### interview
In NestJS I create a PrismaService that extends PrismaClient and connects in onModuleInit, put it in a global PrismaModule, and inject it into services. One instance means one connection pool. I map Prisma error codes to HTTP errors in an exception filter: P2002 to 409 Conflict, P2025 to 404. For transactions across services I pass the tx client down.
