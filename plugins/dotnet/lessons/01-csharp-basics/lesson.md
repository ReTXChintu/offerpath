---
id: csharp-basics
title: C# basics for TypeScript developers
order: 1
minutes: 14
interviewWeight: 2
topics: [c#, csharp, .net, types, decimal, var, string interpolation, top-level statements]
---

## concept
Every step in this plugin is one C# file, compiled as `Program.cs` in a real .NET 8 runner (C# 12). Press **Check** to compile it and run the hidden checks. Compile errors show with their line.

## step greet-and-gst
title: Types, decimal and string interpolation
kind: code
lang: csharp
check: lib
minutes: 5

### concept
C# looks like TypeScript, but **its types are real**: they exist at run time, the compiler checks them strictly, and there is no `any`.

| TypeScript | C# |
|---|---|
| `let n: number = 5` | `int n = 5;` |
| `const city = 'Pune'` | `var city = "Pune";` (`var` = the type is inferred, still strongly typed) |
| `` `Hi ${name}` `` | `$"Hi {name}"` |
| `'a'` or `"a"` | `"a"` is a `string`, `'a'` is a `char` |
| `function add(a: number, b: number)` | `static int Add(int a, int b)` (methods live in classes) |
| `===` | `==` (on strings it compares the text) |

**Which number type?** `int` for counts and ids, `long` for big numbers, `double` for ratios (fast, not exact: `0.1 + 0.2 != 0.3`, as in JS), and **`decimal` for money** (exact for base-10 values; literals need the `m` suffix: `18.5m`).

A new project's `Program.cs` has **top-level statements**: lines at the top run first, like a Node script. Classes go below them:

```csharp
Console.WriteLine(Basics.Greet("Asha", 9));   // runs first

public static class Basics                    // a static class: a bag of functions
{
    public static string Greet(string name, int hour) => $"Hello, {name}";
}
```

`=>` here is an **expression-bodied member**: a one-line method. Names: `PascalCase` for classes, methods and properties, `camelCase` for locals and parameters.

### interview
C# is statically typed and compiled; `var` only means the compiler infers the type, and the variable is still strongly typed. For money I use decimal, not double, because double can't store values like 0.1 exactly. Coming from TypeScript the syntax felt familiar, but in C# the types exist at run time, so there is reflection, real generics and no any.

### task
Fill in two methods in `Basics`:

1. `Greet(name, hour)` returns `"Good morning, Asha!"` when `hour` is less than 12, `"Good afternoon, Asha!"` when it is less than 18, otherwise `"Good evening, Asha!"`.
2. `TotalWithGst(price, quantity)` returns price × quantity plus 18% GST, rounded to 2 decimals with `Math.Round(value, 2)`. Use `decimal` all the way.

### hints
1. Greet needs two if checks in order (before 12, before 18) and a last return for the evening. An interpolated string starts with a dollar sign.
2. Adding 18% is the same as multiplying by 1.18. Write that number with the m suffix so the maths stays decimal, then round the result with Math.Round and 2.

## step integer-maths
title: Integer division and double
kind: predict
minutes: 2
answer: 1

### concept
Arithmetic follows the **types** of the operands. Two `int`s give an `int`: the part after the point is cut off. One `double` or `decimal` operand makes the whole result that type.

### interview
In C# the result type of arithmetic comes from the operands, so seven divided by two with two ints is three. I make one operand a double or a decimal when I need the fraction, and I use decimal for money because double has binary rounding errors.

### task
What does this print?

```csharp
int a = 7, b = 2;
Console.WriteLine($"{a / b} {a / 2.0} {0.1 + 0.2 == 0.3}");
```

### choices
1. `3 3.5 False`
2. `3.5 3.5 True`
3. `3 3.5 True`
4. `3.5 3 False`

### why
`a / b` divides two ints, so it is `3`. `a / 2.0` has a double operand, so it is `3.5`. `0.1 + 0.2` in double is `0.30000000000000004`, so the comparison is `False`; with decimals (`0.1m + 0.2m == 0.3m`) it would be `True`.

## step count-words
title: Arrays, loops and string methods
kind: code
lang: csharp
check: lib
minutes: 4

### concept
An array `string[]` has a fixed size; `List<string>` (next lessons) can grow. Loop with `foreach (var word in words)`. Useful string members: `Length`, `ToUpper()`, `ToLower()`, `Trim()`, `StartsWith(...)`, `Contains(...)`, `Split(...)`. Strings are **immutable**: every method returns a new string. To build a long string in a loop, use `StringBuilder` instead of `+=`.

```csharp
var words = "React, Node and .NET".Split(' ', StringSplitOptions.RemoveEmptyEntries);
foreach (var w in words)
    Console.WriteLine(w.Trim(',').ToUpper());
```

### interview
Strings in C# are immutable, so each change makes a new string; in a loop that builds text I use StringBuilder. Arrays have a fixed length, and for a list that grows I use List of T. Most string methods take a StringComparison argument, and I pass OrdinalIgnoreCase when I compare without case.

### task
1. `CountLongWords(words, minLength)` returns how many words have at least `minLength` characters.
2. `Initials(fullName)` returns the first letter of each word, upper-case: `"asha  rao"` → `"AR"`. Ignore extra spaces.

### hints
1. Keep a counter and add one inside a foreach loop when a word is long enough. The length of a string is its Length property.
2. For Initials, split the name on spaces and remove the empty parts with StringSplitOptions, then take the first character of each part and make it upper-case. char has a ToUpper method too.
