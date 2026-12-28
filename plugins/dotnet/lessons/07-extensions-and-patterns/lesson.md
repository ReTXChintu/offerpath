---
id: extensions-and-patterns
title: Extension methods and pattern matching
order: 7
minutes: 10
interviewWeight: 2
topics: [c#, extension methods, pattern matching, switch expression, property patterns, tuple patterns]
---

## step extension-method
title: An extension method
kind: code
lang: csharp
check: lib
minutes: 4

### concept
An **extension method** adds a method to a type you don't own. It is a static method in a static class, and its first parameter has `this`:

```csharp
public static class StringExtensions
{
    public static bool IsBlank(this string? text) => string.IsNullOrWhiteSpace(text);
}

"  ".IsBlank();   // true: called as if it were string's own method
```

All of LINQ is extension methods on `IEnumerable<T>`, and so are the `builder.Services.AddSomething()` calls in ASP.NET Core. They need a `using` of their namespace to be visible.

`Regex.Replace(text, pattern, replacement)` (namespace `System.Text.RegularExpressions`) replaces every match of a regular expression.

### interview
Extension methods are static methods whose first parameter has this, so they can be called like instance methods on a type I don't own. LINQ and the ASP.NET Core setup calls like AddControllers are built that way. I use them for small helpers and for grouping service registrations, not to hide important behaviour.

### task
Write the extension method `ToSlug(this string text)` in `StringExtensions`: lower-case, every run of characters that are not a letter or a digit becomes one `-`, and no `-` at the start or end. `"Senior .NET Developer!"` gives `"senior-net-developer"`.

### hints
1. The method is static, in the static class, and its parameter starts with the this keyword.
2. Lower-case first, then let Regex.Replace turn every run of characters outside a to z and 0 to 9 into one dash, then Trim the dash characters from both ends.

## step switch-expressions
title: Switch expressions and patterns
kind: code
lang: csharp
check: lib
minutes: 6

### concept
A **switch expression** picks a value by **patterns**, checked top to bottom:

```csharp
string Label(object? value) => value switch
{
    null => "nothing",
    int n when n < 0 => "negative",          // type pattern + a guard
    0 => "zero",                             // constant pattern
    string { Length: 0 } => "empty text",    // property pattern
    string s => $"text: {s}",
    Job { Remote: true } => "remote job",
    _ => "something else",                    // discard: everything else
};
```

A **tuple pattern** switches on several values at once: `(country, total) switch { ("IN", >= 500m) => 0m, ... }`, with relational patterns like `>= 500m`. The compiler warns when cases are missing or can never match.

### interview
Switch expressions with patterns replace long if-else chains: type patterns, property patterns, relational patterns and tuple patterns, with when guards for extra conditions. They return a value, the compiler warns about unreachable or missing cases, and the rules read like a table.

### task
1. `Describe(object? value)`, one switch expression:
   - `null` → `"nothing"`; a negative `int` → `"negative number"`; `0` → `"zero"`; any other `int` → `"number"`;
   - an empty `string` → `"empty text"`; any other string → `"text of N chars"`;
   - a `Job` with `Remote` true → `"remote job"`; any other `Job` → `"office job"`;
   - anything else → `"unknown"`.
2. `ShippingFee(country, orderTotal)` with a tuple switch: India (`"IN"`) and a total of at least 500 → `0`; India below 500 → `40`; other countries with a total of at least 5000 → `0`; other countries → `250`.

### hints
1. Order matters: put the negative int case, with a when guard, before the plain int case, and the remote Job before the plain Job.
2. For empty text use a property pattern on Length; for the other strings capture the string in a variable to read its length.
3. ShippingFee switches on the pair of country and total; the discard matches any value in one position.
