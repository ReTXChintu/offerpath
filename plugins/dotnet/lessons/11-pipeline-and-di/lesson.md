---
id: pipeline-and-di
title: Middleware, DI lifetimes, options and errors
order: 11
minutes: 24
interviewWeight: 3
topics: [asp.net core, middleware, request pipeline, dependency injection, di lifetimes, singleton, scoped, transient, captive dependency, options pattern, configuration, iexceptionhandler, logging, structured logging]
---

## step middleware
title: Middleware and the pipeline order
kind: code
lang: csharp
check: lib
minutes: 6

### concept
**Middleware** is Express middleware: each one gets the request, may do something, and calls `next` (or doesn't, to short-circuit). They run **in the order you add them**, and the response goes back through them in reverse.

```csharp
app.Use(async (context, next) =>            // inline, like app.use((req, res, next) => ...)
{
    if (!context.Request.Headers.ContainsKey("X-Tenant"))
    {
        context.Response.StatusCode = 400;
        await context.Response.WriteAsync("Missing tenant");
        return;                               // short-circuit: no next, the endpoint never runs
    }
    await next(context);
});

app.UseMiddleware<MyMiddleware>();          // a class with a RequestDelegate and InvokeAsync(HttpContext)
```

Response headers must be set **before** the body starts. `context.Response.OnStarting(() => { ...; return Task.CompletedTask; })` runs just before that, which suits a timing header. The usual order in real apps: exception handler, HTTPS redirection, static files, routing, CORS, authentication, authorization, endpoints.

### interview
Middleware components form a pipeline: each one can act on the request, call the next one, and act on the response on the way back, or short-circuit and answer itself. Order matters, so the exception handler goes first, and authentication goes before authorization, both before the endpoints. Cross-cutting things like correlation ids, timing and API keys fit well as middleware.

### task
Add three middlewares, **in this order**:

1. `RequestTimingMiddleware` (the class below, registered with `UseMiddleware`): adds `X-Elapsed-Ms` (whole milliseconds) to **every** response, including the 401s from step 3.
2. A correlation id: when the request has an `X-Request-Id` header, send the same value back in the response header `X-Request-Id`; otherwise send a new `Guid`.
3. An API key check: paths that start with `/admin` need the header `X-Api-Key: secret123`. Without it, or with a wrong key, answer **401** with the text `Missing or wrong API key`, and the endpoint must **not** run. `/health` stays public.

### hints
1. In the timing class, start a Stopwatch, register an OnStarting callback that writes the elapsed milliseconds into the response headers, then await next.
2. The correlation id reads the request header with FirstOrDefault and falls back to a new Guid as text; set the response header before calling next.
3. Request.Path has StartsWithSegments. For a bad key, set the status code, write the text and return without calling next.

## step di-lifetimes
title: "DI lifetimes: find the captive dependency"
kind: code
lang: csharp
check: lib
minutes: 5

### concept
ASP.NET Core's DI container (like NestJS providers) creates your services. Each registration has a **lifetime**:

| Lifetime | One instance per… | Typical use |
|---|---|---|
| `AddSingleton` | the whole app | caches, counters, configuration, `HttpClient` factories |
| `AddScoped` | HTTP request | `DbContext`, the current user, unit of work |
| `AddTransient` | injection (every time) | small stateless helpers |

The classic bug is a **captive dependency**: a singleton that takes a scoped service in its constructor keeps the **first** request's instance forever. In Development, ASP.NET Core's **scope validation** refuses to start an app with that mistake.

### interview
Singleton means one instance for the app, scoped one per request, and transient a new one on every injection. A service must never depend on something with a shorter lifetime: a singleton holding a scoped DbContext is a captive dependency that keeps the first request's instance and causes threading bugs. Scope validation in Development catches it, and from a singleton I create a scope with IServiceScopeFactory when I need scoped services.

### task
The app has three bugs, all in the **registrations** (marked `// lifetime?`):

1. `GET /ids` returns `requestId` (the `RequestContext` the endpoint gets) and `auditRequestId` (the one `AuditService` sees). They must be **equal within a request** and **different across requests**.
2. `GET /visits` should count every visit since the app started (1, 2, 3…). It always says 1.
3. `GET /transient` gets `Helper` twice; the two ids must be **different**.

Change only the lifetimes. The check also starts your app in Development, where scope validation must pass.

### hints
1. RequestContext is per request. AuditService uses it, so it can't live longer than a request either.
2. A counter for the whole app needs one instance for the whole app; a helper that must be new on every injection is the shortest lifetime.

## step options-pattern
title: Configuration and the options pattern
kind: code
lang: csharp
check: lib
minutes: 6

### concept
Configuration comes from several **providers**, later ones winning: `appsettings.json`, `appsettings.{Environment}.json`, user secrets (Development), **environment variables** (`JobBoard__PageSize=50`, with a double underscore for `:`), and the command line. `config["JobBoard:PageSize"]` reads one raw string.

The **options pattern** binds a section to a typed class and validates it:

```csharp
builder.Services.AddOptions<SmtpOptions>()
    .BindConfiguration("Smtp")       // the "Smtp" section
    .ValidateDataAnnotations()       // [Required], [Range], [EmailAddress] on the class
    .ValidateOnStart();              // a bad value stops the app at startup, not on first use

app.MapGet("/x", (IOptions<SmtpOptions> o) => o.Value.Host);
```

`IOptions<T>` is read once; `IOptionsSnapshot<T>` (per request) and `IOptionsMonitor<T>` (with change events) see reloaded files. The step's `appsettings.json` is given:

```json
{ "JobBoard": { "SiteName": "Jobs Lab", "PageSize": 25, "SupportEmail": "help@jobslab.dev" } }
```

### interview
I bind configuration sections to typed classes with the options pattern instead of reading raw strings, and validate them with data annotations and ValidateOnStart, so a wrong setting fails at startup instead of in production traffic. Values are layered: appsettings, the environment file, user secrets, environment variables, the command line, so each environment overrides only what differs, and secrets never go in appsettings.

### task
1. Finish `JobBoardOptions`: `SiteName` required; `PageSize` between 1 and 100; `SupportEmail` required and an email address.
2. Register it with the options pattern: bind the `JobBoard` section, validate with data annotations, and validate on start.
3. `GET /settings` returns `{ siteName, pageSize, supportEmail }` from `IOptions<JobBoardOptions>`.

The check also starts your app with overrides (like environment variables): another page size must show in `/settings`, and `PageSize = 0` must stop the app at startup.

### hints
1. The three attributes you need are Required, Range and EmailAddress.
2. AddOptions of your class, then BindConfiguration with the section name, ValidateDataAnnotations and ValidateOnStart, chained.
3. The endpoint takes IOptions of your class and returns an anonymous object built from its Value.

## step exception-handler
title: Global error handling and structured logging
kind: code
lang: csharp
check: lib
minutes: 7

### concept
Don't put try/catch in every endpoint. Since .NET 8, one **`IExceptionHandler`** turns exceptions into responses:

```csharp
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();
var app = builder.Build();
app.UseExceptionHandler();             // first in the pipeline

public class GlobalExceptionHandler(ILogger<GlobalExceptionHandler> logger, IProblemDetailsService problems) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception ex, CancellationToken ct)
    {
        http.Response.StatusCode = 500;
        return await problems.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = http,
            Exception = ex,
            ProblemDetails = { Status = 500, Title = "Something went wrong" },
        });
    }
}
```

**Structured logging**: write `logger.LogInformation("Fetched job {JobId}", id)`, not `$"Fetched job {id}"`. The template keeps `JobId` as a named property that Seq, Application Insights or Elastic can search. `logger.LogError(ex, "...")` keeps the exception with its stack trace. Never send an unexpected exception's message to the client: it can hold secrets.

### interview
I handle errors in one place with IExceptionHandler and ProblemDetails: known exceptions map to 400 or 404 with their message, and anything else becomes a generic 500 whose details only go to the logs. I log with message templates, not string interpolation, so values like JobId stay structured and searchable, and I always pass the exception object to LogError.

### task
The endpoints are given; they throw. Add global error handling and logging:

1. Register `AddProblemDetails()` and `AddExceptionHandler<GlobalExceptionHandler>()`, and add `app.UseExceptionHandler()`.
2. `GlobalExceptionHandler` writes ProblemDetails:
   - `NotFoundException` → **404**, title `"Not found"`, `detail` = the message;
   - `ArgumentException` → **400**, title `"Bad request"`, `detail` = the message;
   - anything else → **500**, title `"Something went wrong"`, and the response must **not** contain the exception message.
3. Log 500s at Error level **with the exception**.
4. In `GET /jobs/{id}`, log at Information with the template `"Fetched job {JobId}"`, so `JobId` is a structured property.

### hints
1. The handler gets a logger and the problem details service through a primary constructor. A switch expression on the exception can give the status and the title together as a tuple.
2. Set the response status code, then let the problem details service write a ProblemDetailsContext; leave Detail empty for the 500.
3. Endpoints can ask for an ILogger of Program as a parameter. Pass the id as an argument after the template instead of interpolating it.
