---
id: streams
title: Streams, lambdas and Optional
order: 6
minutes: 18
interviewWeight: 3
topics: [java, streams, lambda, method reference, collectors, groupingby, optional, lazy evaluation, functional interface]
---

## step pipeline
title: filter, sort, map
kind: code
lang: java
check: lib
minutes: 5

### concept
A **stream** is Java's version of `array.filter().map()`:

```java
List<String> names = people.stream()
        .filter(p -> p.age() >= 18)
        .sorted(Comparator.comparing(Person::name))
        .map(Person::name)
        .limit(10)
        .toList();                      // Java 16; before: collect(Collectors.toList())
```

`p -> p.age()` is a lambda; `Person::name` is a **method reference**, short for `p -> p.name()`.

What differs from JavaScript:

- A stream is **lazy**. `filter` and `map` are intermediate operations: they only describe the work. It starts at the **terminal** operation (`toList`, `count`, `findFirst`, `forEach`), and each element goes through the whole pipeline before the next one. With `limit` or `findFirst` the rest is never looked at.
- A stream can be used **once**. The list behind it isn't changed.
- `toList()` gives an unmodifiable list.
- For numbers there are `IntStream` and `mapToInt(...)` with `sum()` and `average()`, without boxing.

`Comparator`s combine: `Comparator.comparing(Job::company).thenComparing(Job::title)`; `comparingInt(...)`; `.reversed()`.

A lambda can read local variables only when they are **effectively final** (assigned once).

### interview
A stream describes a pipeline: intermediate operations such as filter and map are lazy, and nothing runs until a terminal operation like toList. Elements go through one at a time, so findFirst can stop early. A stream is single use and doesn't change its source. I keep the lambdas free of side effects, and I use parallel streams only for big CPU-bound work after measuring, because they share one common thread pool.

### task
Write `topTitles(jobs, minSalary, max)`: the **titles** of the open jobs that pay at least `minSalary`, best paid first, jobs with the same salary by title from A to Z, at most `max` of them.

### hints
1. The order of the operations matters: filter first, then sort while you still have whole jobs, and take the title only afterwards.
2. Build the comparator from comparingInt and reverse it before you add the second rule; if you reverse at the end, the titles are reversed too.
3. limit takes the first elements after the sort.

## step grouping
title: groupingBy and other collectors
kind: code
lang: java
check: lib
minutes: 6

### concept
`collect` gathers a stream into a structure. The one you'll be asked for is `groupingBy`:

```java
Map<String, List<Order>> byCity = orders.stream()
        .collect(Collectors.groupingBy(Order::city));

Map<String, Long> howMany = orders.stream()
        .collect(Collectors.groupingBy(Order::city, Collectors.counting()));

Map<String, Double> average = orders.stream()
        .collect(Collectors.groupingBy(Order::city, TreeMap::new, Collectors.averagingInt(Order::total)));
```

The second argument is a **downstream** collector: what to do with each group (`counting`, `summingInt`, `averagingInt`, `mapping(f, toList())`, `maxBy`). A map supplier in the middle chooses the map, here a sorted one.

`toMap(key, value)` makes a map with one value per key, and **throws an `IllegalStateException` when a key comes twice**. A third argument says how to merge: `toMap(Order::city, o -> o, (a, b) -> a)`.

It is `GROUP BY` in memory. When the rows come from a database, let the database group them.

### interview
groupingBy is like SQL's GROUP BY: a classifier function gives the key, and a downstream collector such as counting or averagingInt reduces each group. toMap throws on a duplicate key unless I pass a merge function. If the data is in a database I group in the query, because loading all rows to group them in Java wastes memory.

### task
Complete the class `Stats`:

1. `countByCompany(jobs)`: company → number of jobs, companies sorted from A to Z.
2. `titlesByCompany(jobs)`: company → the titles of its jobs, in the order of the list.
3. `bestPaid(jobs)`: company → its job with the highest salary; with equal salaries the first one in the list.

### hints
1. For the first two, groupingBy takes a downstream collector. The first one also needs the form with a map supplier in the middle.
2. In the second, each group should hold titles instead of jobs: there is a downstream collector that maps first and then collects.
3. For the best job per company think of toMap with a merge function: it gets the job already there and the new one, and returns the one to keep.

## step optional
title: Optional instead of null
kind: code
lang: java
check: lib
minutes: 5

### concept
An `Optional<T>` is a return value that says "there may be nothing here". You know the idea as `T | undefined` with `?.` and `??`:

| TypeScript | Java |
|---|---|
| `user?.email` | `user.map(User::email)` |
| `x ?? 'none'` | `x.orElse("none")` |
| `x ?? load()` | `x.orElseGet(() -> load())` |
| `if (!x) throw new …` | `x.orElseThrow(() -> new …)` |

```java
String city = findUser(id)              // Optional<User>
        .map(User::address)             // empty when address() is null
        .map(Address::city)
        .filter(c -> !c.isBlank())
        .orElse("unknown");
```

When the function itself returns an `Optional`, use `flatMap`, or you get an `Optional<Optional<…>>`.

`orElse(x)` always computes `x`, also when it isn't needed; `orElseGet` computes it only then. `get()` without a check is the old null error with another name. Use `Optional` for **return values**, not for fields, parameters or lists (return an empty list instead).

### interview
Optional makes "maybe no result" part of a method's return type, so the caller has to think about it. I chain map, flatMap and filter and end with orElse, orElseGet or orElseThrow; I avoid get, and I don't use Optional for fields or parameters. orElse evaluates its argument every time, so for a database call I use orElseGet.

### task
Rewrite the class `Contacts` without a single `null` check or `get()`:

1. `recruiterEmail(jobId)`: the email of the job's recruiter in lower case, or `"unknown"` when there is no such job, no recruiter, no email or a blank one.
2. `recruiterOrThrow(jobId)`: the recruiter, or a `NoSuchElementException` with the message `No recruiter for job <id>`.
3. `cachedOrLoaded(cached, loader)`: the cached name if there is one, else what the loader gives. The loader is slow: it must **not** be called when it isn't needed.

### hints
1. findJob returns an Optional already. The job's recruiter() may be null, and map turns a null result into an empty Optional.
2. A blank email is there, but not wanted: that is a filter.
3. In the third method compare orElse with orElseGet: which one runs its argument only when it must?
