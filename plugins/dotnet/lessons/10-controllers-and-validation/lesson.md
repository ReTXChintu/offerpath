---
id: controllers-and-validation
title: Controllers, model binding and validation
order: 10
minutes: 12
interviewWeight: 3
topics: [asp.net core, controllers, apicontroller, model binding, validation, data annotations, fromquery, fromheader, createdataction]
---

## step controller-crud
title: A controller with [ApiController]
kind: code
lang: csharp
check: lib
minutes: 6

### concept
**Controllers** are the classic way to build ASP.NET Core APIs, like NestJS controllers:

| NestJS | ASP.NET Core |
|---|---|
| `@Controller('api/jobs')` | `[ApiController]` + `[Route("api/jobs")]` on a class that extends `ControllerBase` |
| `@Get(':id')` | `[HttpGet("{id:int}")]` |
| `@Post()` + `@Body() dto` | `[HttpPost]` + a parameter of a class type (read from the body) |
| constructor injection | constructor injection (the same idea) |

```csharp
[ApiController]
[Route("api/jobs")]
public class JobsController(JobStore store) : ControllerBase
{
    [HttpGet("{id:int}")]
    public ActionResult<Job> GetById(int id) => store.Find(id) is { } job ? job : NotFound();
}
```

`ActionResult<T>` lets a method return either a `T` (200) or a result such as `NotFound()`. `CreatedAtAction(nameof(GetById), new { id = job.Id }, job)` returns 201 with a `Location` built from that action's route. Controllers need `builder.Services.AddControllers()` and `app.MapControllers()`.

The store must keep its data between requests, so register it as a **singleton**: `builder.Services.AddSingleton<JobStore>()`.

### interview
Controllers group related endpoints in a class that extends ControllerBase, with attribute routing, and get their dependencies through the constructor. ApiController adds automatic 400 responses for invalid models and body binding by default. I return ActionResult of T, so a method can return the object or a status result, and CreatedAtAction for 201 with a Location header. Minimal APIs are lighter; controllers fit bigger APIs with filters and conventions.

### task
Write `JobsController` at `api/jobs` using the given `JobStore` (registered as a singleton):

1. `GET /api/jobs` → 200 with all jobs.
2. `GET /api/jobs/{id}` → 200 or 404.
3. `POST /api/jobs` → **201** with `Location: /api/jobs/{id}` (use `CreatedAtAction`) and the job.
4. `PUT /api/jobs/{id}` with `{ title, company }` → **204** if updated, **404** if missing.
5. `DELETE /api/jobs/{id}` → 204 or 404.

Remember `AddControllers()`, `MapControllers()` and the singleton registration.

### hints
1. Put both attributes on the class, extend ControllerBase, and take the JobStore in a primary constructor.
2. Each action has an Http attribute with its route template; the ones with an id use the int constraint.
3. Update and Delete in the store return a bool: NoContent when true, NotFound when false.

## step validation-and-binding
title: Validation attributes and binding sources
kind: code
lang: csharp
check: lib
minutes: 6

### concept
With `[ApiController]`, a request body that breaks a **validation attribute** gets an automatic **400** ValidationProblem, before your action runs. The attributes are in `System.ComponentModel.DataAnnotations`:

```csharp
public class SignUp
{
    [Required, StringLength(50, MinimumLength = 3)] public string UserName { get; set; } = "";
    [Required, EmailAddress] public string Email { get; set; } = "";
    [Range(18, 120)] public int Age { get; set; }
    [MaxLength(5)] public List<string> Tags { get; set; } = new();
}
```

Where a parameter comes from: the route (`{id}`), `[FromQuery]` (`?skill=react`), `[FromHeader(Name = "X-User")]`, `[FromBody]` (the default for class types with `[ApiController]`). A query value that can't be converted (`minYears=abc`) is a 400 too. For complex rules, **FluentValidation** is the popular library.

### interview
With ApiController, model validation runs before the action, and an invalid body returns a 400 ValidationProblem with errors per field, so I don't write those checks by hand. I use data annotations for simple rules and FluentValidation for rules that depend on several fields or on services. Binding attributes like FromQuery and FromHeader say where each parameter comes from.

### task
A `CandidateStore` and `CandidatesController` are given. Finish them:

1. Add validation attributes to `CandidateRequest`: `Name` required, 2 to 100 characters; `Email` required and a valid email address; `YearsOfExperience` 0 to 50; at most 10 `Skills`.
2. `GET /api/candidates/search?skill=react&minYears=2` → the candidates that have that skill (ignore case) **and** at least `minYears` years. Both query values are optional (`minYears` defaults to 0).
3. `GET /api/whoami` → `{ "user": "<the X-User header>" }`, or `"anonymous"` when the header is missing.

### hints
1. Required, StringLength with a MinimumLength, EmailAddress, Range and MaxLength cover all four rules.
2. The search action has a route template of its own; its skill parameter is a nullable string from the query, and minYears an int from the query with a default value.
3. For the skill, Contains on the list accepts a comparer, so pass StringComparer.OrdinalIgnoreCase. A whoami parameter bound from the header named X-User can be null.
