# .NET interview questions

Short model answers. Say them in your own words, with an example from the lessons or the jobs tracker project. Each one is something you practised in the lessons.

### 1. What is the difference between .NET Framework, .NET Core and .NET 8?
**.NET Framework** (up to 4.8.x) is the old, Windows-only runtime; it only gets fixes now. **.NET Core** was the cross-platform, open-source rewrite; from version 5 it is just called **.NET** (5, 6, 7, 8, 9, 10). Even versions are LTS (long-term support, three years): .NET 8 (2023; its support ended in November 2026) and .NET 10 (2025, the current LTS). The lessons run on .NET 8 with C# 12; what they teach is the same on .NET 10. New projects use modern .NET; old enterprise apps on .NET Framework are often migrated step by step.

### 2. Explain the DI lifetimes: singleton, scoped and transient.
**Singleton**: one instance for the whole app (caches, configuration, `HttpClient` factories). **Scoped**: one per HTTP request (`DbContext`, unit of work, current-user services). **Transient**: a new instance every time it's injected (small stateless helpers). Rule: a service must not depend on one with a shorter lifetime.

### 3. What is a captive dependency and how do you find it?
A singleton that takes a scoped service in its constructor keeps the first request's instance forever, for example a shared `DbContext` across threads. In Development, ASP.NET Core validates scopes and throws "Cannot consume scoped service from singleton" at startup; in Production it silently misbehaves. Fix the lifetimes, or create a scope with `IServiceScopeFactory` inside the singleton.

### 4. How does the middleware pipeline work? Does order matter?
Each middleware receives the `HttpContext` and a `next` delegate; it can work before and after calling `next`, or short-circuit. Order matters a lot: exception handling first, then HTTPS/HSTS, static files, routing, CORS, **authentication before authorization**, custom middleware, and endpoints last. If you put `UseAuthorization` before `UseAuthentication`, the user is never known.

### 5. Minimal APIs or controllers?
Minimal APIs are lightweight and great for small services and simple endpoints; they use `MapGet`/`MapPost`, `TypedResults` and `MapGroup`. Controllers group actions in classes, have filters, `[ApiController]` conventions like automatic validation, and are what most enterprise codebases use. Both share the same routing, DI and middleware, so I pick by team convention and size.

### 6. What does `[ApiController]` do?
It requires attribute routing, infers binding sources (complex types from the body), returns **400 ValidationProblemDetails** automatically when model validation fails, and returns ProblemDetails bodies for error status codes. Without it you would check `ModelState.IsValid` yourself.

### 7. `IEnumerable<T>` vs `IQueryable<T>`?
`IEnumerable<T>` runs in memory: LINQ uses delegates on objects already loaded. `IQueryable<T>` builds an expression tree that a provider like EF Core translates to SQL, so filtering, sorting and paging run in the database. Calling `AsEnumerable()` or `ToList()` too early pulls all rows into memory first, a common performance bug.

### 8. What is deferred execution in LINQ?
Most LINQ operators don't run when you write them; they run when you enumerate the result (`foreach`, `ToList`, `Count`, `First`). If you enumerate a query twice it runs twice, and with EF Core that means two SQL queries. Materialise once with `ToList()` when you need the results more than once.

### 9. How does `async`/`await` work in ASP.NET Core, and why use it?
`await` on I/O (database, HTTP, files) releases the thread back to the thread pool while waiting, and the method continues later, possibly on another thread. That lets a server handle many concurrent requests with few threads. Async doesn't make CPU work faster; it improves scalability for I/O-bound work.

### 10. What are async deadlocks, and what is `ConfigureAwait(false)`?
Blocking on async code with `.Result` or `.Wait()` can deadlock where there's a synchronization context (old ASP.NET, WinForms, WPF): the continuation waits for the blocked thread. `ConfigureAwait(false)` says "don't come back to the captured context", which avoids that and is recommended in **library** code. ASP.NET Core has no synchronization context, so it doesn't deadlock there, but blocking still wastes threads; the real fix is async all the way.

### 11. `Task.WhenAll` vs awaiting one by one?
Awaiting in a loop runs calls sequentially: total time is the sum. Starting all tasks and then `await Task.WhenAll(tasks)` runs them concurrently: total time is about the slowest one. Careful: a `DbContext` is not thread-safe, so don't run parallel queries on the same context.

### 12. Value types vs reference types?
Value types (`int`, `decimal`, `bool`, `DateTime`, `struct`) hold their data directly and are **copied** on assignment; they're often on the stack or inline in objects. Reference types (classes, records, arrays, strings) live on the heap and variables hold a **reference**, so two variables can point to the same object. Boxing happens when a value type is converted to `object`, which allocates.

### 13. What are records and when do you use them?
A `record` is a reference type with **value-based equality**, a readable `ToString`, and non-destructive copies with `with`. Positional records give init-only properties. I use them for DTOs, API requests and responses, and value objects; classes for entities and services with identity and behaviour. `record struct` is the value-type version.

### 14. How does garbage collection work in .NET?
The GC frees heap objects that are no longer reachable. It is **generational**: gen 0 for new objects (collected often and cheaply), gen 1, and gen 2 for long-lived objects; big objects go to the Large Object Heap. You don't free memory manually, but you **dispose** unmanaged resources (connections, files, streams) with `using`/`IDisposable`. Avoid unnecessary allocations in hot paths and never call `GC.Collect()` in normal code.

### 15. How does EF Core change tracking work? When do you use `AsNoTracking`?
Entities loaded by a `DbContext` are tracked: EF keeps a snapshot and, on `SaveChanges`, compares and sends UPDATEs only for changed columns, in one transaction. Tracking costs memory and CPU, so for read-only queries I use `AsNoTracking()` or project with `Select` into DTOs. For updates I load tracked entities, change them, and save once.

### 16. What is the N+1 problem and how do you fix it?
Loading a list with one query and then running one more query per row to get related data, for example a company per job: 100 rows means 101 queries. Fix it with `Include` (eager loading with a JOIN) or, better for APIs, a `Select` projection that loads only the needed columns in one query. Lazy loading makes N+1 easy to create by accident.

### 17. How do you prevent SQL injection with EF Core?
LINQ queries are always parameterized. For raw SQL I use `FromSql($"... {value}")` or `ExecuteSql($"...")`, where interpolated values become SQL parameters; or `FromSqlRaw` with placeholders and parameters. I never concatenate user input into SQL strings. I also whitelist things that can't be parameters, like sort columns.

### 18. How do you handle errors globally in a Web API?
Throw meaningful exceptions in the code and map them in one place: in .NET 8 an `IExceptionHandler` registered with `AddExceptionHandler` and `UseExceptionHandler`, plus `AddProblemDetails`. Not-found becomes 404, validation 400, conflicts 409, everything else 500, always as ProblemDetails. Unexpected errors are logged with the exception, and their details are never returned to the client.

### 19. How do you secure an API with JWT?
`AddAuthentication().AddJwtBearer(...)` validates the token's signature, issuer, audience and expiry on each request; `UseAuthentication` then `UseAuthorization`. Endpoints use `[Authorize]` or `RequireAuthorization`, with policies like `RequireRole("admin")` or claim requirements. 401 means no valid token, 403 means authenticated but not allowed. Keys live in Key Vault or user secrets, tokens are short-lived, and in enterprise setups an identity provider like Microsoft Entra ID issues them.

### 20. Configuration and the options pattern?
Configuration comes from appsettings.json, `appsettings.{Environment}.json`, user secrets, environment variables (`Section__Key`) and command-line arguments, each overriding the previous. I bind sections to typed classes with `AddOptions<T>().BindConfiguration("Section").ValidateDataAnnotations().ValidateOnStart()` and inject `IOptions<T>`, or `IOptionsSnapshot`/`IOptionsMonitor` when values can change at runtime.

### 21. How do you test an ASP.NET Core API?
Unit tests with xUnit for business logic, using `[Fact]` and `[Theory]` and Moq or NSubstitute for boundaries like email or external APIs. Integration tests with `WebApplicationFactory<Program>`, which boots the real app in memory; I swap the database for SQLite in memory or a Testcontainers SQL Server with `ConfigureTestServices`. Tests are independent and create their own data. I care about what bugs the tests would catch, not only coverage numbers.

### 22. Which SOLID principle do you use most? Give an example.
Dependency inversion: services depend on interfaces like `IClock`, `IEmailSender` or a repository, injected through the constructor, and DI wires the real implementations. That keeps business logic free of infrastructure and makes unit tests simple. Open/closed comes next: new behaviour as new strategy classes registered in DI, instead of growing a switch statement.
