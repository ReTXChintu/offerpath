---
id: null-and-exceptions
title: Null safety and exceptions
order: 2
minutes: 14
interviewWeight: 3
topics: [c#, nullable reference types, null, exceptions, try catch, throw, exception filters, tryparse]
---

## step display-name
title: Nullable types, ?. and ??
kind: code
lang: csharp
check: lib
minutes: 4

### concept
C# has only `null` (no `undefined`). With **nullable reference types** (on by default in new projects) the compiler tracks null like TypeScript's `strictNullChecks`:

| TypeScript | C# |
|---|---|
| `name: string` | `string name` (should never be null) |
| `nickname?: string` | `string? nickname` |
| `user?.name` | `user?.Name` |
| `a ?? b`, `a ??= b` | `a ?? b`, `a ??= b` |
| `user!.name` | `user!.Name` (null-forgiving: "trust me") |

```csharp
string? nickname = null;
int length = nickname?.Length ?? 0;   // 0
```

Nullable reference types give **warnings, not errors**: read them, they often point at real bugs. Value types (`int`, `bool`, `DateTime`) can't be null unless you write `int?` (`Nullable<int>`, with `.HasValue` and `.Value`).

A **record** is a short way to write a data class: `public record User(string FullName, string? Nickname);` gives a constructor and two read-only properties.

### interview
I keep nullable reference types on, so the compiler warns me when I might use a null, like strictNullChecks in TypeScript. I use the null-conditional operator and null-coalescing for optional values, and guard clauses such as ArgumentNullException.ThrowIfNull at the edges of my code. The warnings don't stop the build, so I treat them as bugs to fix.

### task
`DisplayName(User? user)` returns the nickname if there is one, else the full name, and `"Guest"` when `user` is null. Write it as one expression.

### hints
1. Chain the null-coalescing operator: try the nickname first, then the full name, then the word Guest.
2. user itself can be null, so read its properties with the null-conditional operator (a question mark before the dot).

## step parse-age
title: Throwing and catching exceptions
kind: code
lang: csharp
check: lib
minutes: 6

### concept
C# throws objects that derive from `Exception`. Common ones: `ArgumentException` (bad input; subclasses `ArgumentNullException` and `ArgumentOutOfRangeException`), `InvalidOperationException` (wrong state), `KeyNotFoundException`, `FormatException`, `NotSupportedException`.

```csharp
public class InvalidAgeException : Exception
{
    public InvalidAgeException(string message) : base(message) { }
}

try { Save(); }
catch (DbException ex) when (ex.IsTransient)   // an exception filter
{
    Retry();
}
catch (ArgumentException)                       // also catches its subclasses
{
    throw;                                      // re-throw and KEEP the stack trace
}
finally { Cleanup(); }                          // always runs
```

- Catch the **most specific** type first.
- `throw;` keeps the original stack trace; `throw ex;` resets it (a classic interview question).
- For expected failures, prefer `int.TryParse(text, out var n)` to catching `FormatException`: exceptions are for exceptional cases.

### interview
I throw specific exception types, catch the most specific type first, and re-throw with a bare throw so the stack trace stays. Exception filters with when let me catch only the cases I can handle. For expected failures like parsing user input I use TryParse instead of exceptions, because exceptions are slow and hide the normal flow.

### task
1. Create `InvalidAgeException` (it derives from `Exception` and takes a message).
2. `ParseAge(string? input)`:
   - null, empty or only spaces: throw `ArgumentException` with the message `"Age is required"`;
   - not a whole number: throw `InvalidAgeException` with the message `'abc' is not a number` (the input in single quotes);
   - below 0 or above 150: throw `ArgumentOutOfRangeException`;
   - otherwise return the number.
3. `TryParseAge(string? input)` returns the age, or `null` when `ParseAge` throws an `ArgumentException` (any subclass) or an `InvalidAgeException`. Use try/catch.

### hints
1. string has a static IsNullOrWhiteSpace method for the first rule, and int.TryParse with an out variable tells you whether the text is a number without throwing.
2. A custom exception passes its message to the base Exception constructor.
3. In TryParseAge, one catch with a when filter can accept both exception types; or write two catch blocks that both return null.

## step finally-order
title: What runs when
kind: predict
minutes: 2
answer: 2

### concept
`finally` runs whether the `try` block finishes, returns early or throws. A `catch` runs only for an exception of its type (or a subclass). After a handled exception, code continues after the whole try statement.

### interview
A finally block always runs, after the try or after the matching catch, even when the try returns early, which is why cleanup goes there or in a using statement. Using with IDisposable is the short form of try and finally for files and connections.

### task
What does this print?

```csharp
try
{
    Console.Write("A");
    throw new ArgumentOutOfRangeException("x");
    Console.Write("B");
}
catch (ArgumentException) { Console.Write("C"); }
catch (Exception) { Console.Write("D"); }
finally { Console.Write("E"); }
Console.Write("F");
```

### choices
1. `ACDEF`
2. `ACEF`
3. `ADEF`
4. `ABCEF`

### why
`A` prints, then the throw skips `B`. `ArgumentOutOfRangeException` is a subclass of `ArgumentException`, so the first matching catch prints `C`; only one catch runs. `finally` prints `E`, and the code after the try statement prints `F`.
