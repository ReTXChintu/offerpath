---
id: solid-and-patterns
title: SOLID, dependency inversion and design patterns
order: 8
minutes: 17
interviewWeight: 3
topics: [c#, solid, dependency inversion, dependency injection, strategy pattern, decorator pattern, open closed principle, design patterns]
---

## step dependency-inversion
title: Dependency inversion makes code testable
kind: code
lang: csharp
check: lib
minutes: 6

### concept
**SOLID** in one line each:

- **S**ingle responsibility: one reason to change per class.
- **O**pen/closed: add behaviour by adding code (a new class), not by editing old code.
- **L**iskov substitution: a subclass must work wherever its base class is expected.
- **I**nterface segregation: small, focused interfaces.
- **D**ependency inversion: depend on abstractions (interfaces), and get them from outside.

This class can't be unit tested: it reads the real clock and sends real email.

```csharp
public class ReportService
{
    public void Send() => new SmtpEmailSender().Send(DateTime.Now.ToString());
}
```

Inverted, it asks for what it needs in its **constructor**, and a test passes fakes. C# 12 **primary constructors** make this short:

```csharp
public class ReportService(IClock clock, IEmailSender email)
{
    public void Send() => email.Send(clock.Today.ToString());
}
```

ASP.NET Core's DI container then creates it with the real implementations (next lessons).

### interview
Dependency inversion means a class depends on interfaces and receives them through its constructor instead of creating them, so the real implementations are chosen at the composition root and tests can pass fakes. I inject things like the clock and email sender instead of calling DateTime.Now or new SmtpClient inside business logic, which makes the code deterministic to test.

### task
Refactor `InvoiceService` so it can be tested:

1. Keep the interfaces `IClock` and `IEmailSender` as they are.
2. `InvoiceService` gets both through its constructor, `(IClock clock, IEmailSender email)`: no `DateTime.Now` and no `new SmtpEmailSender()` inside it.
3. `SendReminder(invoice)`: if the invoice is paid, or its `DueDate` is today or later, send nothing and return `false`. Otherwise send one email to `invoice.CustomerEmail` with the subject `"Payment reminder"` and the body `"Invoice INV-7 is 3 days overdue"` (the number and the days since `DueDate`), and return `true`.
4. Create the service in the top-level code with `SystemClock` and `ConsoleEmailSender`.

### hints
1. A primary constructor on the class, with the two interfaces as parameters, makes them available in every method.
2. Read today from the injected clock. DateOnly has a DayNumber property, so the days overdue are today's DayNumber minus the due date's.
3. Return false early for a paid invoice or one that isn't overdue yet, before anything is sent.

## step strategy
title: The strategy pattern
kind: code
lang: csharp
check: lib
minutes: 5

### concept
The **strategy pattern** puts each variant of an algorithm in its own class behind one interface, so the caller picks one at run time instead of a growing `switch`. Adding a variant means adding a class: open/closed in action.

```csharp
public interface IShipping { string Code { get; } decimal Cost(decimal weight); }
public class Express : IShipping { public string Code => "EXPRESS"; public decimal Cost(decimal w) => 99 + w * 10; }
```

With DI you register every strategy, and a consumer that asks for `IEnumerable<IShipping>` gets all of them. Turning them into a dictionary by code makes the lookup O(1); `ToDictionary(s => s.Code, StringComparer.OrdinalIgnoreCase)` ignores case.

### interview
The strategy pattern puts each variant of a behaviour behind one interface, and the caller picks one at run time. With dependency injection I register all implementations and inject IEnumerable of the interface, so adding a new discount or payment provider means adding a class and a registration, without touching the existing code. That is the open closed principle.

### task
`IDiscountStrategy` has `Code` and `Apply(total)`. Write:

1. `NoDiscount`: code `"NONE"`, returns the total unchanged.
2. `PercentOff`: code `"PERCENT10"`, 10% off.
3. `FlatOff`: code `"FLAT100"`, 100 off, but never below 0.
4. `Checkout` gets `IEnumerable<IDiscountStrategy>` in its constructor. `Total(amount, code)` picks the strategy by code (**ignoring case**) and applies it. An unknown code throws `ArgumentException` with the message `"Unknown discount code: XYZ"`.

The check also passes a new strategy your code has never seen.

### hints
1. Each strategy is a small class that implements the interface: a Code property and an Apply method. Math.Max keeps the flat discount from going below zero.
2. In the Checkout constructor, turn the strategies into a dictionary keyed by Code, with an ignore-case comparer.
3. In Total, TryGetValue finds the strategy; when it fails, throw the ArgumentException with the code in the message.

## step decorator
title: The decorator pattern
kind: code
lang: csharp
check: lib
minutes: 5

### concept
A **decorator** implements the same interface as the object it wraps, passes every call through, and adds something around it: logging, caching, retries, timing. Callers can't tell the difference, and the wrapped class doesn't change.

```csharp
public class TimedSender(IEmailSender inner) : IEmailSender
{
    public void Send(string to, string subject, string body)
    {
        var sw = Stopwatch.StartNew();
        inner.Send(to, subject, body);           // the real work
        Console.WriteLine($"sent in {sw.ElapsedMilliseconds} ms");
    }
}
```

A **repository** hides how data is stored behind an interface (`GetById`, `GetAll`, `Add`, `Delete`), so services and tests don't care whether it is a list, EF Core or an API.

### interview
A decorator wraps an object that implements the same interface and adds behaviour around the calls, like logging or caching, without changing the original class; it follows the open closed and single responsibility principles. In ASP.NET Core, middleware and HttpClient delegating handlers work the same way, and libraries like Scrutor can register decorators in DI.

### task
1. `InMemoryJobRepository` implements `IJobRepository`: `Add` gives each job the next id (1, 2, 3…, never reused) and returns the stored job (use `job with { Id = ... }`); `GetAll` returns the jobs in id order; `Delete` returns `true` only if it removed something.
2. `LoggingJobRepository` is a decorator: it wraps another `IJobRepository`, passes every call through, and adds a line to `Log` for writes: `"Added 1: React Dev"` after `Add`, and `"Deleted 1"` after a successful `Delete` (nothing for a failed one).

### hints
1. Keep a list and a next-id counter in the in-memory repository; RemoveAll returns how many items it removed.
2. The decorator stores the inner repository from its constructor; the read methods just return what the inner one returns.
3. Log after the inner call, using the job that the inner Add returned, so the line has the real id.
