---
id: project
title: "Mini project: a jobs tracker API"
order: 15
minutes: 19
interviewWeight: 2
topics: [asp.net core, ef core, minimal apis, business rules, pagination, projection, problemdetails, enums]
project: true
---

## concept
You build the core of a real **jobs tracker** API (it tracks your own applications: Wishlist, Applied, Interview, Offer, Rejected): a business rule, an endpoint that uses it with EF Core, and the list query with filters and pages. The full project, with controllers, migrations, xUnit tests and a React front end, is in `interview-lab/playgrounds/dotnet/final-project/` (`dotnet run`, `dotnet test`). Each step's starter has the earlier steps done.

## step status-rules
title: Status rules as a tuple switch
kind: code
lang: csharp
check: lib
minutes: 5

### concept
Business rules belong in plain code that is easy to test, not inside controllers. An application moves through statuses, and only some moves are allowed:

| From | Allowed to |
|---|---|
| any status | itself (no change) |
| Wishlist | Applied, Rejected |
| Applied | Interview, Offer, Rejected |
| Interview | Offer, Rejected |
| Offer, Rejected | nothing else (final) |

A tuple switch with `or` patterns writes the table almost as it is: `(Status.Applied, Status.Interview or Status.Offer) => true`. A **when** guard handles "the same status": `_ when from == to => true`. An `enum` is a named set of int constants; with `JsonStringEnumConverter` the API sends `"Applied"` instead of `1`.

### interview
I keep business rules like allowed status changes in a small pure function, a tuple switch that reads like the rules table, so it is trivial to unit test with a theory and the controller only calls it. Anything not listed is refused by the discard case, which is safer than listing the forbidden moves.

### task
`StatusRules.CanMove(from, to)` returns `true` only for the moves in the table (and for staying on the same status).

### hints
1. Switch on the pair of from and to. The first arm can use a when guard for equal statuses.
2. One arm per starting status that has moves, using or patterns for the allowed targets, and a discard arm that returns false for everything else.

## step status-endpoint
title: "PATCH /status: rules, 404, 409 and EF Core"
kind: code
lang: csharp
check: lib
minutes: 7

### concept
The endpoint loads the entity (tracked), checks the rule, changes it and saves. Status codes:

- no such application → **404**;
- a move the rules forbid → **409 Conflict** as ProblemDetails, with a clear title;
- done → **204 No Content**.

```csharp
app.MapPatch("/api/orders/{id:int}/status", async (int id, ChangeStatus body, ShopDb db) =>
{
    var order = await db.Orders.FindAsync(id);   // tracked
    if (order is null) return Results.NotFound();
    order.Status = body.Status;
    await db.SaveChangesAsync();
    return Results.NoContent();
});
```

`TrackerDb` is registered with `AddDbContext` (scoped: one per request) and endpoints get it as a parameter. `x ??= value` sets `x` only when it is null.

### interview
For a state change I use PATCH on a sub-resource like status, load the entity, check the business rule, and return 404 when it doesn't exist, 409 Conflict with a ProblemDetails body when the rule refuses the move, and 204 when it worked. The DbContext is scoped per request and injected into the handler, and change tracking turns my property change into one UPDATE.

### task
Write `PATCH /api/applications/{id}/status` with the body `{ "status": "Applied" }`:

- 404 when there is no such application;
- when `StatusRules.CanMove` refuses: **409** Problem with the title `"Status change not allowed"` and the detail `"Cannot move from Wishlist to Interview."`;
- otherwise set the status, and when the new status is `Applied`, set `AppliedOn` to today (UTC) **if it is empty**; save and return **204**.

The app seeds three applications: 1 Acme (Applied, applied on 2026-12-01), 2 Globex (Interview), 3 Initech (Wishlist, no date).

### hints
1. The handler takes the id, a ChangeStatusRequest body and the TrackerDb; it needs IResult as its return type, and FindAsync loads the application.
2. Return Results.Problem with the title, the detail built from both statuses, and the 409 status code when the rule says no.
3. DateOnly.FromDateTime of DateTime.UtcNow gives today; the null-coalescing assignment keeps a date that is already there.

## step filter-and-page
title: "The list query: filter, page, project"
kind: code
lang: csharp
check: lib
minutes: 7

### concept
A list endpoint should never return a whole table. The usual query, built step by step on `IQueryable` (nothing runs until the end):

```csharp
var query = db.Orders.AsNoTracking();
if (status is not null) query = query.Where(o => o.Status == status);
var total = await query.CountAsync();                       // query 1: the total for the pager
var items = await query.OrderByDescending(o => o.Id)        // a stable order before paging
                       .Skip((page - 1) * pageSize).Take(pageSize)
                       .Select(o => new OrderDto(o.Id, o.Number))   // only the needed columns
                       .ToListAsync();                      // query 2: one page
```

Clamp the page size (`Math.Min(pageSize, 50)`), so nobody can ask for a million rows. `EF.Functions.Like(column, pattern)` is SQL's `LIKE`. Offset paging gets slow on deep pages; keyset paging (`WHERE Id < lastId`) fixes that.

### interview
A list query is built on IQueryable: optional filters, a count for the total, then a stable order, Skip and Take for the page, and a projection into a DTO, so EF sends two small SQL queries and never loads the whole table. I clamp the page size, return the total for the pager, and switch to keyset pagination when users page deep into big tables.

### task
`ApplicationQueries.ListAsync(db, status, q, page, pageSize)` returns a `PagedResult<ApplicationDto>`:

- `status` (optional) keeps only that status; `q` (optional) keeps applications whose company or role contains it;
- newest first (highest `Id` first), then page `page` of `pageSize` items; a `pageSize` above **50** is cut to 50, and the result says the size really used;
- `TotalCount` is the number of matching applications (all pages);
- read-only: **not tracked**, and items made with the projection `ApplicationDto.Projection`, in **two** SQL queries (the count and the page).

### hints
1. Start from the Applications set with AsNoTracking, and add a Where for each filter that was given; EF.Functions.Like with percent signs around q works for both columns.
2. Clamp the page size first, count the filtered query, then order by Id descending, Skip the earlier pages, Take one page and Select with the given projection.
3. Build the PagedResult from the items, the page, the clamped page size and the count.
