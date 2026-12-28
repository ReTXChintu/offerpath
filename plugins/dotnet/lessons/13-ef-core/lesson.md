---
id: ef-core
title: Entity Framework Core
order: 13
minutes: 28
interviewWeight: 3
topics: [entity framework, ef core, dbcontext, fluent api, migrations, relationships, n+1, include, asnotracking, projection, change tracking, transactions, raw sql, sql injection]
---

## concept
EF Core is .NET's ORM, like Prisma or TypeORM. These steps use SQLite in memory (the checks count the SQL your code sends); on SQL Server or PostgreSQL only the provider line changes (`UseSqlServer`, `UseNpgsql`).

## step model-config
title: DbContext, entities and relationships
kind: code
lang: csharp
check: lib
minutes: 6

### concept
A **DbContext** is a unit of work over the database; each `DbSet<T>` is a table. Plain classes are entities: `Id` is the key by convention, and navigation properties (`Company`, `List<Job>`) make relationships. The **Fluent API** in `OnModelCreating` adds what conventions can't guess:

```csharp
protected override void OnModelCreating(ModelBuilder model)
{
    model.Entity<Order>(e =>
    {
        e.Property(o => o.Number).IsRequired().HasMaxLength(20);
        e.HasIndex(o => o.Number).IsUnique();
        e.Property(o => o.Total).HasPrecision(18, 2);
        e.HasOne(o => o.Customer).WithMany(c => c.Orders)
         .HasForeignKey(o => o.CustomerId).OnDelete(DeleteBehavior.Cascade);
        e.HasMany(o => o.Tags).WithMany(t => t.Orders);   // many-to-many: EF makes the join table
    });
}
```

In a real project, `dotnet ef migrations add InitialCreate` turns the model into a migration (C# code with `Up` and `Down`), and `dotnet ef database update` applies it, like `prisma migrate`.

### interview
I model entities as plain classes and configure them with the Fluent API in OnModelCreating: required columns, lengths, precision for money, unique indexes and relationships with their delete behaviour. Schema changes go through migrations that are reviewed and committed like code. I keep the DbContext scoped, one per request, because it tracks changes and isn't thread-safe.

### task
The entities are written. Finish the model in `JobsDb`:

1. `Company.Name`: required, at most 100 characters, with a **unique** index.
2. `Job.Title`: required, at most 200. `Job.Salary`: precision 18, scale 2.
3. One company has many jobs (`Job.CompanyId`); deleting a company **deletes its jobs** (cascade).
4. Add a `Skills` DbSet. Jobs and skills are **many-to-many**; `Skill.Name` is required, at most 50, unique.

### hints
1. Configure each entity in its own block of model.Entity, with Property for the column rules and HasIndex with IsUnique for the unique names.
2. The relationship starts from the job: HasOne for its company, WithMany for the company's jobs, then the foreign key and the delete behaviour.
3. The many-to-many is HasMany on the job's skills with WithMany on the skill's jobs. The new DbSet is a property like the other two.

## step n-plus-one
title: "N+1 queries: fix them with a projection"
kind: code
lang: csharp
check: lib
minutes: 5

### concept
The **N+1 problem**: one query loads N rows, then the code runs one more query **per row** to get related data. 100 jobs make 101 round trips. Two fixes:

- **Projection**: `Select` only the columns you need, navigations included; EF writes one SQL query with JOINs and subqueries:

```csharp
db.Orders.Select(o => new OrderRow(o.Id, o.Customer.Name, o.Items.Count)).ToListAsync();
```

- **Eager loading** with `Include` (next step), when you need the entities themselves.

A projection into a DTO also tracks nothing and reads less data, so it is the best choice for read-only lists. Lazy loading (proxies) causes N+1 silently, which is why it is off by default.

### interview
N+1 happens when I load a list and then touch a navigation property for each item, so the database gets one query per row. I fix it with a Select projection into a DTO, which EF turns into one query with joins, or with Include when I need the full entities. I look at the generated SQL with logging or ToQueryString to be sure.

### task
`ListAsync(db)` returns `List<JobSummary>` (`Id`, `Title`, the company's `Name`, `SkillCount`) ordered by `Title`. The starter works but makes N+1 queries. Make it **one SQL query** with a `Select` projection. The checks count the queries.

### hints
1. Start from the Jobs DbSet, order by the title, and Select a new JobSummary for each job.
2. Inside the projection you can read the job's company name and the count of its skills directly; EF turns both into SQL. Finish with ToListAsync.

## step tracking
title: Include, AsNoTracking and change tracking
kind: code
lang: csharp
check: lib
minutes: 5

### concept
The DbContext **tracks** the entities it loads: change a property, call `SaveChangesAsync()`, and EF writes an `UPDATE` for exactly what changed. That is how updates work, with no "update" call:

```csharp
var order = await db.Orders.FirstAsync(o => o.Id == id);
order.Status = "Shipped";          // tracked: EF notices
await db.SaveChangesAsync();       // UPDATE Orders SET Status = ... WHERE Id = ...
```

For **read-only** queries, `AsNoTracking()` skips the tracking work: faster and less memory. `Include(c => c.Orders)` loads related entities in the same query (eager loading). `ExecuteUpdateAsync` (EF Core 7+) updates rows in SQL without loading them at all.

### interview
The change tracker records the entities a context loads, so after I modify them, SaveChanges writes only the changed columns in one transaction. For read-only queries I use AsNoTracking for speed, Include to load related data in the same query, and for bulk updates ExecuteUpdate, which runs one SQL statement without loading the rows.

### task
1. `CompaniesWithJobsAsync(db)` returns all companies **with their jobs loaded**, ordered by name, in **one query**, and **not tracked**.
2. `RaiseSalariesAsync(db, companyName, percent)` raises the salary of every job of that company by `percent` % and saves. It returns how many jobs changed.

### hints
1. Chain AsNoTracking, Include for the jobs and OrderBy on the name before ToListAsync.
2. For the raise, load the company's jobs with a Where on the job's company name (tracked, so no AsNoTracking), change each salary in a loop, then save once.

## step raw-sql
title: Raw SQL without SQL injection
kind: code
lang: csharp
check: lib
minutes: 4

### concept
Sometimes you write SQL yourself. Never glue user input into it:

```csharp
// ✗ SQL injection: the input becomes part of the SQL
db.Users.FromSqlRaw("SELECT * FROM Users WHERE Name = '" + name + "'");

// ✓ FromSql takes an interpolated string, and EF turns each {value} into a parameter (@p0)
db.Users.FromSql($"SELECT * FROM Users WHERE Name = {name}");
```

`FromSql` looks like string interpolation, but it is a `FormattableString`: the values are sent separately from the SQL text, so a quote in the input is just data. `ExecuteSql($"...")` does the same for UPDATE and DELETE. LINQ queries are always parameterised.

### interview
EF Core parameterises LINQ queries, and for raw SQL I use FromSql or ExecuteSql with an interpolated string, which EF turns into real parameters, never FromSqlRaw with string concatenation. Parameters keep user input as data, so a value like quote OR 1 equals 1 can't change the query.

### task
`SearchJobsAsync(db, term)` returns the jobs whose `Title` contains `term`, ordered by `Id`, with raw SQL. The starter glues the input into the SQL; the check sends `' OR 1=1 --` and expects **no** results. Use `FromSql` with an interpolated parameter (the pattern is `"%" + term + "%"`).

### hints
1. Build the LIKE pattern with the percent signs in a variable first.
2. Pass an interpolated SQL string to FromSql with that variable in braces, so EF sends it as a parameter; keep the OrderBy on the id.

## step transactions
title: An explicit transaction
kind: code
lang: csharp
check: lib
minutes: 5

### concept
One `SaveChangesAsync()` is already a transaction. When a piece of work needs **several** saves, wrap them in an explicit transaction, so a failure in a later step undoes the earlier ones:

```csharp
await using var tx = await db.Database.BeginTransactionAsync();
// ... several SaveChangesAsync() calls ...
await tx.CommitAsync();   // without Commit, disposing the transaction rolls it back
```

If an exception leaves the block before `CommitAsync`, the `await using` disposes the transaction and everything is rolled back. Transactions give **ACID**: atomic, consistent, isolated, durable.

### interview
SaveChanges is atomic on its own, but when a business operation needs several saves, I use BeginTransaction and commit at the end, so a failure in any step rolls back all of them. I keep transactions short, and with retrying execution strategies on SQL Server I run the transaction inside the strategy.

### task
`TransferBudgetAsync(db, fromId, toId, amount)` does three saved steps (take from one company, give to the other, write an audit entry). Right now a failure in step 2 leaves step 1 saved. Wrap the work in an **explicit transaction**, so if any step throws, **nothing** is saved. The check looks at the database afterwards.

### hints
1. Start the transaction at the top with an await using declaration, from the context's Database property.
2. Commit it after the last save. You don't need a catch: leaving the method with an exception disposes the transaction, which rolls it back.
