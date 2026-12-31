---
id: data-access
title: Repositories and the transaction client
order: 12
minutes: 16
interviewWeight: 2
topics: [nestjs, nestjs repository pattern, nestjs transactions]
---

## step repository
title: A repository behind an abstract class
kind: code
lang: typescript
check: script
minutes: 8

### concept
When services build queries themselves, two things leak into them: the database's shape (`company_name`, `closed_at`) and the need for a database in every test. A **repository** keeps both out. It speaks the language of the business and hides the storage.

In Nest an **abstract class** fits well: unlike an interface it exists at runtime, so it is the type and the injection token at once, and no `@Inject()` is needed:

```ts
export abstract class InvoicesRepository {
  abstract findUnpaid(): Promise<Invoice[]>;
}

@Injectable()
export class SqlInvoicesRepository extends InvoicesRepository {
  constructor(private readonly db: Db) {
    super();
  }
  async findUnpaid() { /* rows → invoices */ }
}

providers: [{ provide: InvoicesRepository, useClass: SqlInvoicesRepository }]
```

The service asks for `InvoicesRepository`. The module picks the SQL one, and a unit test an in-memory one.

It isn't free. `@InjectRepository(User)` from TypeORM or an injected `PrismaService` is already a layer over SQL, and one more class for each entity only pays off when you have real mapping, several stores, or a lot of logic to test without a database.

### interview
I put an abstract repository class between services and the ORM: it is the type and the injection token, the module binds it to the real implementation, and tests bind an in-memory one. The mapping from rows to domain objects stays in it. For simple CRUD I might use the ORM's repository directly, because the extra layer has a cost.

### task
`JobsService` works on database rows. Move that out, without changing what `GET /jobs/open` answers:

- write `SqlJobsRepository`, which uses `Db` and returns `Job` objects: `{ id, title, company, open }`, where `open` means that `closed_at` is null;
- `JobsService` depends on `JobsRepository` only, and keeps its own rule (open jobs, sorted by title);
- bind the two in the module.

### hints
1. Which lines of the service know column names? Those belong in the class that talks to Db. What the service then needs is a list of Job objects.
2. Make the SQL class extend the abstract one and get Db injected, and let it map every row to a Job. In the service take the abstract class as the constructor parameter, then filter and sort. In the module provide the abstract class with useClass.

### why
The check ran `JobsService` with a list in memory and no `Db` anywhere, and its rule still worked. The column names now live in one class.

## step transaction
title: Both writes, or none
kind: code
lang: typescript
check: script
minutes: 8

### concept
Two writes that belong together need a transaction, and every ORM offers it the same way: a callback that receives a **transaction client**. If the callback throws, everything written **through that client** is rolled back:

```ts
await db.transaction(async (tx) => {
  await accounts.withdraw(from, amount, tx);
  await accounts.deposit(to, amount, tx);
});
```

The classic bug hides in a call *inside* the callback: a repository that uses its own injected `db` instead of `tx`. It runs on another connection, outside the transaction, so it isn't rolled back. The code looks right and passes every test in which nothing fails.

So each repository method that can take part accepts the client, with the normal one as the default. (Alternatives: an `EntityManager` passed around in TypeORM, or `AsyncLocalStorage` carrying the transaction, as `@nestjs-cls/transactional` does.)

And keep everything that **can't be rolled back** out of it: a mail that was sent stays sent. Do it **after** the commit.

### interview
I run related writes in the ORM's transaction callback and pass the transaction client to every repository call in it. The usual bug is a repository that uses its own injected client, so its write is outside and survives the rollback. Side effects such as mails or events happen after the commit, or go through an outbox table.

### task
`ApplicationsService.apply` writes an application and then takes one of the job's free places. When no place is left, the second write throws, but the application stays, and the mail has gone out already. Fix it:

- both writes in **one** transaction, so a failure leaves nothing behind;
- the mail only after the transaction has succeeded.

The repositories may take a client as an extra last argument.

### hints
1. Three things happen one after the other. Which of them must be undone together, and which can't be undone at all?
2. Call transaction on the database in the service and do both repository calls in the callback. Each repository method needs to use the client it is given, not its own database, so add a last parameter that defaults to the injected one. Move the mail to the line after the transaction.

### why
With no place left, the application disappeared together with the failed update, and nobody got a mail about it. Had one repository gone on using `this.db`, its row would have stayed.
