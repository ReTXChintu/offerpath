---
id: minimal-apis
title: "ASP.NET Core: minimal APIs"
order: 9
minutes: 16
interviewWeight: 3
topics: [asp.net core, web api, minimal apis, routing, route constraints, status codes, results, problemdetails, rest]
---

## concept
From here on, your file is a whole ASP.NET Core app's `Program.cs`. The checks start it on an in-memory test server (the same trick `WebApplicationFactory` uses in real tests: no port is opened) and send it HTTP requests.

## step get-routes
title: GET endpoints and route constraints
kind: code
lang: csharp
check: lib
minutes: 4

### concept
A **minimal API** is Express-style: map a path to a function.

| Express | ASP.NET Core minimal API |
|---|---|
| `const app = express()` | `var builder = WebApplication.CreateBuilder(args); var app = builder.Build();` |
| `app.get('/jobs', (req, res) => res.json(jobs))` | `app.MapGet("/jobs", () => jobs);` (objects become JSON) |
| `req.params.id` | a parameter with the same name: `app.MapGet("/jobs/{id:int}", (int id) => ...)` |
| `res.status(404).end()` | `return Results.NotFound();` |
| `app.listen(3000)` | `app.Run();` |

`{id:int}` is a **route constraint**: `/jobs/abc` doesn't match the route at all, so it is a 404 without your code running. `Results` (or `TypedResults`) has the usual answers: `Ok(value)`, `NotFound()`, `Created(location, value)`, `NoContent()`, `BadRequest()`, `Conflict()`. JSON uses camelCase names (`Id` becomes `"id"`).

A pattern that is handy here: `list.FirstOrDefault(j => j.Id == id) is { } job` is true when a job was found, and puts it in `job`.

### interview
Minimal APIs map routes straight to handlers, like Express: MapGet, MapPost and the rest, with parameters bound from the route, query or body by name and type. Route constraints such as int stop wrong URLs before my code runs. I return Results or TypedResults for the status codes, and the objects I return are serialised to camelCase JSON by System.Text.Json.

### task
The jobs live in the `jobs` list. Add:

1. `GET /jobs` → 200 with all jobs (a JSON array).
2. `GET /jobs/{id}` (an int) → 200 with the job, or 404 if there is none. `/jobs/abc` must be a 404 too.

### hints
1. The list endpoint can return the list itself: ASP.NET Core writes it as JSON with status 200.
2. For one job, add the int constraint to the route parameter, find the job with FirstOrDefault, and return Results.Ok with it or Results.NotFound.

## step create-and-delete
title: POST 201 Created and DELETE 204
kind: code
lang: csharp
check: lib
minutes: 5

### concept
REST status codes interviewers expect:

| Request | Success | Common errors |
|---|---|---|
| `GET /jobs/1` | 200 OK | 404 Not Found |
| `POST /jobs` | **201 Created** with a `Location` header pointing to the new item | 400, 409 |
| `PUT /jobs/1` | 200 OK or 204 No Content | 400, 404 |
| `DELETE /jobs/1` | **204 No Content** | 404 |

A parameter of a record type is read from the **JSON body**: `app.MapPost("/jobs", (CreateJob input) => ...)`. `Results.Created($"/jobs/{job.Id}", job)` sets both the status and the `Location` header. A DTO (`CreateJob`) is the shape the client sends; it has no `Id`, because the server makes it.

### interview
For a create I return 201 Created with a Location header pointing to the new resource and the created object in the body, and for a delete 204 No Content, or 404 when the item doesn't exist. I bind the body to a request DTO instead of the entity, so clients can't set fields like the id.

### task
1. `POST /jobs` with JSON `{ "title": "...", "company": "..." }` → **201 Created** with a `Location` header `/jobs/{id}` and the new job. Ids start at 1 and go up.
2. `DELETE /jobs/{id}` → **204 No Content**, or **404** if there is no such job.

### hints
1. The POST handler takes a CreateJob parameter, makes a Job with the next id (increase the counter), adds it to the list and returns Results.Created with the path and the job.
2. For DELETE, RemoveAll on the list returns how many jobs it removed: more than zero means NoContent, otherwise NotFound.

## step problem-details
title: Errors as ProblemDetails
kind: code
lang: csharp
check: lib
minutes: 6

### concept
**ProblemDetails** (RFC 9457) is the standard JSON shape for errors, with the content type `application/problem+json`:

```json
{ "type": "...", "title": "Email already registered", "status": 409, "detail": "..." }
```

- `builder.Services.AddProblemDetails()` turns it on; `app.UseStatusCodePages()` gives a body to empty error responses, such as 404 for an unknown route.
- `Results.Problem(title: "...", statusCode: 409)` sends one.
- `Results.ValidationProblem(errors)` sends a 400 with an `errors` object: `{ "email": ["Email is not valid."] }`.

A lambda that returns different kinds of results needs a common return type: write `IResult` before the parameters, `IResult (CreateAccount input) => ...`.

### interview
I return errors as ProblemDetails, the RFC standard, so every error has the same shape: type, title, status and detail, and validation errors add an errors object by field. AddProblemDetails plus UseStatusCodePages and the exception handler make even framework errors use it, which keeps the frontend's error handling simple.

### task
1. Add `AddProblemDetails()` and `app.UseStatusCodePages()`, so an unknown route answers **404 as `application/problem+json`**.
2. `POST /accounts` with `{ "email": "..." }`:
   - an email without `@` → **400** `ValidationProblem` with errors `{ "email": ["Email is not valid."] }`;
   - an email that is already registered (ignore case) → **409** Problem with the title `"Email already registered"`;
   - otherwise → **201** with `Location: /accounts/{id}` and `{ id, email }`.
3. `GET /accounts/{id}` → 200, or a **404 Problem** with the title `"Account not found"`.

### hints
1. The service registration goes on builder.Services before Build; the status code pages middleware goes on app after it.
2. Check the email in order: missing at sign first, then a duplicate with Any and an ignore-case comparison, and only then create.
3. ValidationProblem takes a dictionary from field name to an array of messages; Problem takes a title and a statusCode, and StatusCodes has named constants.
