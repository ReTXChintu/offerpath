---
id: classes-and-records
title: Classes, properties and records
order: 3
minutes: 14
interviewWeight: 3
topics: [c#, classes, properties, encapsulation, records, with, value equality, struct, class vs record]
---

## step bank-account
title: A class that protects its state
kind: code
lang: csharp
check: lib
minutes: 6

### concept
A C# class keeps its data in **properties** with their own access rules:

```csharp
public class Job
{
    public Job(string title, decimal salary = 0)   // constructor, optional parameter
    {
        Title = title;
        Salary = salary;
    }

    public string Title { get; }                   // read-only after the constructor
    public decimal Salary { get; private set; }    // anyone reads, only the class writes
    public bool IsHighPaying => Salary > 2_000_000m;  // computed, no storage
}
```

Unlike a TypeScript object, nobody outside can set `Salary` here: the compiler refuses. That is **encapsulation**: the class checks every change in its methods, so an object can never be in an invalid state. `nameof(amount)` gives the text `"amount"`, handy for exception messages.

### interview
I use properties with the narrowest access that works: get only, or get with a private set, and I validate in the constructor and in the methods that change state. Then an object can never be invalid, and the rules live in one place instead of in every caller. Computed properties like IsPremium have no storage and are always up to date.

### task
Finish `BankAccount`:

- The constructor takes `owner` and an optional `openingBalance` (default `0`). A negative opening balance throws `ArgumentOutOfRangeException`.
- `Owner` is read-only. `Balance` can be read by anyone but changed only inside the class.
- `Deposit(amount)`: an amount of 0 or less throws `ArgumentOutOfRangeException`; otherwise it is added.
- `Withdraw(amount)`: an amount of 0 or less throws `ArgumentOutOfRangeException`; more than the balance throws `InvalidOperationException("Insufficient funds")`.
- `IsPremium` is `true` when the balance is more than `100000`.

### hints
1. Owner needs only a getter; Balance needs a getter and a private setter. Both are set in the constructor.
2. Give the constructor parameter a default value of 0, and check it before you store it.
3. In Withdraw, check the amount first, then the balance, and change the balance only when both checks pass. IsPremium can be an expression-bodied property.

## step records-and-with
title: Records, value equality and with
kind: code
lang: csharp
check: lib
minutes: 4

### concept
A **record** is a class made for data. One line gives a constructor, read-only properties, **value equality** (two records with the same values are `==`), a readable `ToString()` and **`with`** for copies:

```csharp
public record JobPosting(string Title, string Company, decimal Salary);

var a = new JobPosting("Dev", "Acme", 100m);
var b = a with { Salary = 120m };   // a new object; a is unchanged
Console.WriteLine(a == new JobPosting("Dev", "Acme", 100m)); // True
```

`with` is like `{ ...job, salary: 120 }` in JavaScript. Records suit DTOs, events and value objects. A `struct` is a **value type** (copied on assignment, lives inline); a `record struct` is both. Classes and records are **reference types**: two variables can point to the same object.

### interview
I use classes for things with behaviour and identity, like services and entities, and records for immutable data like DTOs, because records give value equality, a readable ToString and with expressions for copies. Value types such as structs are copied on assignment, while reference types share one object.

### task
1. `Offers.WithRaise(job, percent)` returns a **copy** of the record with the salary raised by `percent` %. The original must not change.
2. `Offers.SameRole(a, b)` returns `true` when two postings have the same title and company, whatever the salary. Use `with` and record equality (no comparing the fields one by one).

### hints
1. A with expression copies the record and changes only the properties you name. A raise of p percent multiplies the salary by one plus p over 100 (keep it decimal).
2. For SameRole, make both postings have the same salary with with, then compare the two copies with the equality operator.

## step record-equality
title: Class or record equality
kind: predict
minutes: 2
answer: 3

### concept
`==` on a **class** compares references: is it the same object? On a **record** it compares the values of every property. On a `string` it compares the text.

### interview
For classes equality is by reference unless I override Equals and GetHashCode; records generate value-based equality for me. That matters for dictionary keys, HashSet and tests that compare objects.

### task
What does this print?

```csharp
class PointC { public int X; public PointC(int x) => X = x; }
record PointR(int X);

Console.WriteLine($"{new PointC(1) == new PointC(1)} {new PointR(1) == new PointR(1)}");
```

### choices
1. `True True`
2. `False False`
3. `False True`
4. `True False`

### why
Two `new PointC(1)` are two different objects, and a class compares references, so `False`. A record compares values, and both have `X = 1`, so `True`.
