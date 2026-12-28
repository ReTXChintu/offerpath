---
id: linq
title: "LINQ: filter, map and reduce in C#"
order: 5
minutes: 18
interviewWeight: 3
topics: [c#, linq, where, select, orderby, groupby, selectmany, deferred execution, ienumerable]
---

## step filter-sort-project
title: Where, OrderBy, Select
kind: code
lang: csharp
check: lib
minutes: 5

### concept
LINQ is C#'s version of JavaScript's array methods, for any `IEnumerable<T>`:

| JavaScript | LINQ |
|---|---|
| `filter(j => j.remote)` | `Where(j => j.Remote)` |
| `map(j => j.title)` | `Select(j => j.Title)` |
| `sort((a, b) => b.salary - a.salary)` | `OrderByDescending(j => j.Salary)` (then `ThenBy` for ties) |
| `find(...)` | `FirstOrDefault(...)` (null when nothing matches) |
| `some(...)` / `every(...)` | `Any(...)` / `All(...)` |
| `reduce` | `Sum`, `Average`, `Max`, `MaxBy`, `Aggregate` |

```csharp
var titles = jobs.Where(j => j.City == "Pune")
                 .OrderByDescending(j => j.Salary)
                 .Select(j => j.Title)
                 .ToList();          // run it now and keep the result
```

`OrderBy` doesn't change the source list: it returns a new sequence. `MaxBy(j => j.Salary)` returns the whole item with the highest salary (or null for an empty sequence).

### interview
LINQ gives me declarative queries over any IEnumerable: Where to filter, Select to project, OrderBy and ThenBy to sort, and aggregates like Sum and Max. It reads like the JavaScript array methods but works on any sequence and, with EF Core, the same query is translated to SQL. I call ToList when I want the result now, so the query doesn't run again.

### task
Write these with LINQ (no loops):

1. `RemoteTitles(jobs)`: the titles of the remote jobs, highest salary first.
2. `HighestPaidIn(jobs, city)`: the job with the highest salary in that city, or `null` if there is none.
3. `AllPayAtLeast(jobs, minimum)`: `true` if every job pays at least `minimum`.

### hints
1. RemoteTitles is three calls in a row: filter on Remote, sort by salary from high to low, then project to the title, and finish with ToList.
2. HighestPaidIn filters on the city first, then MaxBy on the salary, which already gives null for an empty sequence.
3. AllPayAtLeast is one call to All with a condition on the salary.

## step group-by
title: GroupBy and ToDictionary
kind: code
lang: csharp
check: lib
minutes: 4

### concept
`GroupBy(j => j.City)` makes groups: each group has a `Key` (the city) and is itself a sequence of the jobs in it, so you can call `Count()`, `Sum(...)` or `Average(...)` on it. `ToDictionary(keySelector, valueSelector)` turns a sequence into a dictionary:

```csharp
var countByCompany = jobs.GroupBy(j => j.Company)
                         .ToDictionary(g => g.Key, g => g.Count());
```

This is SQL's `GROUP BY` with an aggregate. With EF Core, a `GroupBy` that ends in an aggregate is translated to SQL.

### interview
GroupBy splits a sequence into groups by a key, and each group is a sequence I can aggregate, like GROUP BY in SQL. I often finish with ToDictionary for fast lookups by that key. With EF Core I make sure the grouping ends in an aggregate so it runs in the database.

### task
1. `AverageSalaryByCity(jobs)`: a dictionary from city to the average salary of its jobs.
2. `RemoteCountByCity(jobs)`: a dictionary from city to how many **remote** jobs it has. Cities with no remote job are not in it.

### hints
1. Group by the city and turn the groups into a dictionary: the key is the group's Key and the value is the group's average salary.
2. For the remote count, filter first, then group, then use Count for the value.

## step select-many
title: SelectMany, then sort by two keys
kind: code
lang: csharp
check: lib
minutes: 5

### concept
`SelectMany` is JavaScript's `flatMap`: every job has an array of skills, and `jobs.SelectMany(j => j.Skills)` is one flat sequence of all skills. To rank them, group the same skills, sort by the group's size, and break ties with `ThenBy`:

```csharp
words.GroupBy(w => w)
     .OrderByDescending(g => g.Count())
     .ThenBy(g => g.Key)        // equal counts: A to Z
     .Take(3)                   // the first 3, like slice(0, 3)
     .Select(g => g.Key);
```

### interview
SelectMany flattens nested sequences, like flatMap. For a top N by frequency I group equal items, order by the group count descending, break ties with ThenBy so the result is stable and predictable, then Take N.

### task
`TopSkills(jobs, n)` returns the `n` most common skills over all jobs: most common first, and skills with equal counts sorted by name, A to Z.

### hints
1. Flatten all the skills into one sequence first, then group equal skills together.
2. Sort the groups by their count from high to low, then by their key, take n, and project each group to its key.

## step deferred-execution
title: Deferred execution
kind: predict
minutes: 3
answer: 1

### concept
Most LINQ operators are **lazy** (deferred): `Where` and `Select` build a query, and nothing runs until you loop over it or call `ToList()`, `Count()`, `First()`… Each time you enumerate the query, it runs **again**, against the data as it is then. `ToList()` runs it once and keeps a snapshot.

### interview
LINQ queries on IEnumerable use deferred execution: they run when enumerated, and every enumeration runs them again. So I call ToList when I need a stable snapshot or will read the result several times, and I watch for multiple enumeration warnings, because with EF Core each enumeration is another database query.

### task
What does this print?

```csharp
var numbers = new List<int> { 1, 2, 3 };
var big = numbers.Where(n => n > 1);
var snapshot = big.ToList();
numbers.Add(4);
Console.WriteLine($"{big.Count()} {snapshot.Count}");
```

### choices
1. `3 2`
2. `2 2`
3. `3 3`
4. `2 3`

### why
`big` is a query, not a list: `Count()` runs it now, after 4 was added, so it finds 2, 3 and 4. `snapshot` was made by `ToList()` before the `Add`, so it still holds 2 and 3.
