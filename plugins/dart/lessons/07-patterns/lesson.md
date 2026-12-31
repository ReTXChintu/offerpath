---
id: patterns
title: "Records, patterns and sealed classes"
order: 7
minutes: 22
interviewWeight: 3
topics: [dart, dart 3, records, pattern matching, sealed classes, switch]
---

## concept
Dart 3 (May 2023) added three features that work together: **records** (small bundles of values), **patterns** (take a value apart and test its shape at once) and **sealed classes** (a closed set of subtypes the compiler knows). If an interviewer asks "what is new in Dart 3", this lesson is the answer.

## step records
title: "Records: several values, no class"
kind: code
lang: dart
check: lib
minutes: 7

### concept
A **record** groups values without declaring a class. It is immutable, and two records with the same shape and values are **equal**:

```dart
(String, int) pair = ('dart', 3);                 // positional fields: pair.$1, pair.$2
({int min, int max}) range = (min: 1, max: 9);    // named fields: range.min, range.max

(1, 'a') == (1, 'a');                             // true: value equality, hashCode included
```

The main use is **returning more than one value**, with types, where JavaScript would return an array or an object:

```dart
(int, int) divide(int a, int b) => (a ~/ b, a % b);

final (quotient, rest) = divide(17, 5);           // destructuring: two new variables
final (:min, :max) = minMax([3, 9, 1]);           // named fields: `:min` is short for `min: min`
(a, b) = (b, a);                                  // swap
```

Use a record for a local, throwaway group. Use a class when the thing has a name in your domain, behaviour, or validation.

Record equality compares each field with `==`. So a record that holds a **list** is only equal to another when both hold the very same list object, because lists themselves compare by identity.

### interview
A record is an anonymous, immutable aggregate of positional and named fields, with structural typing and value equality built in. I use it to return several values from a function and destructure them at the call site, and for map keys made of two values. When the data has behaviour or a meaning in the domain, I use a class.

### task
1. `minMax(numbers)` returns a record with the named fields `min` and `max`. An empty list throws an `ArgumentError`.
2. `parseEntry(line)` turns `'dart: 3'` into the positional record `('dart', 3)`. The name and the number are trimmed. A line with no colon, an empty name or a number that is not a whole number throws a `FormatException`. Only the **first** colon splits: `'a:b: 2'` is not valid, because `'b: 2'` is not a number.
3. `rangeText(numbers)` returns `'1..9'` for `[3, 9, 1]`, using `minMax` and destructuring.

### hints
1. A record literal is written in round brackets, with name and colon for named fields. The starter returns records of the right shape with the wrong values.
2. For parseEntry, find the position of the first colon. Everything before it is the name, everything after it the number. Reject the line when there is no colon, when the trimmed name is empty, or when the number does not parse.
3. In rangeText, destructure the record that minMax returns into two local variables, then build the text from them.

## step sealed-switch
title: "Sealed classes and exhaustive switch"
kind: code
lang: dart
check: lib
minutes: 8

### concept
A **sealed** class is abstract, and all its direct subtypes must be in the **same file**. So the compiler knows the full list, and a `switch` over it is checked for **exhaustiveness**:

```dart
sealed class Shape {}
class Circle extends Shape { Circle(this.radius); final double radius; }
class Square extends Shape { Square(this.side); final double side; }

double area(Shape shape) => switch (shape) {
  Circle(radius: final r) => 3.14159 * r * r,
  Square(:final side) => side * side,     // `:final side` is short for `side: final side`
};                                        // no default needed
```

Add `class Triangle extends Shape` and **every** such switch stops compiling until it handles triangles. That is the point: the compiler finds all the places you forgot. A `default` or a wildcard `_` switches this help off, so leave it out for sealed types.

This is Dart's version of a TypeScript discriminated union with a `never` check, but built into the language. It is how state is modelled in Bloc and Riverpod (`Loading`, `Data`, `Error`).

The pieces you see above:

- A **switch expression** returns a value: `pattern => result`, comma separated, no `break`, no `return`.
- `Circle(radius: final r)` is an **object pattern**: "is it a Circle? then bind its radius to `r`".
- A **guard** adds a condition: `Loaded(:final items) when items.isEmpty => ...`. Cases are tried from top to bottom.

### interview
A sealed class has a fixed set of direct subtypes, all in the same library, so a switch over it is exhaustive without a default: if I add a subtype, every switch that doesn't handle it becomes a compile error. Together with object patterns that destructure the fields, it gives algebraic data types, which I use for UI state such as loading, data and error, so that an unhandled state can't reach production.

### task
`LoadState` is a sealed class with three subtypes. Write `statusText(state)` as a **switch expression with no wildcard and no default**:

| State | Text |
|---|---|
| `Loading()` | `'Loading...'` |
| `Loaded` with no items | `'Nothing here yet'` |
| `Loaded` with one item | `'1 item'` |
| `Loaded` with more | `'<n> items'` |
| `Failed` with `canRetry` | `'Failed: <message>. Tap to retry'` |
| `Failed` otherwise | `'Failed: <message>'` |

### hints
1. Replace the wildcard with one or more cases per subtype. Once the wildcard is gone, the compiler tells you which states are still missing.
2. An object pattern can bind a field to a variable, and a case can have a guard after the word when. Put the more specific case (no items, one item) above the general one.
3. For the failed state, bind both fields in the pattern and choose the ending with a conditional expression, or write two cases with a guard.

## step json-patterns
title: "Patterns for JSON: check the shape and take it apart"
kind: code
lang: dart
check: lib
minutes: 7

### concept
Decoded JSON is `Object?` all the way down: maps, lists, strings, numbers, booleans and null. Before Dart 3 you tested and cast every level. A **pattern** checks the shape and binds the parts in one step:

```dart
if (json case {'id': int id, 'name': String name}) {
  // only here, and id and name are typed
}

final text = switch (json) {
  [int x, int y] => 'point $x,$y',                       // a list of exactly two ints
  {'type': 'user', 'name': String name} => 'user $name', // a map with these keys (others are ignored)
  {'error': String message} => 'error $message',
  _ => 'unknown',                                        // everything else
};
```

- A **map pattern** matches when the keys exist and their values match. Extra keys are fine.
- A **list pattern** needs the exact length, unless it has a rest element: `[first, ...]`.
- A constant in a pattern (`'user'`, `42`) must be equal; `String name` tests the type and binds it; `_` matches anything.
- `when` adds a condition, as in the last step.

One trap with JSON: `jsonDecode` creates `List<dynamic>` and `Map<String, dynamic>`. A pattern `'tags': List<String> tags` **never matches** such a list, because a `List<dynamic>` is not a `List<String>` even when it holds only strings. Match `List tags`, then convert: `tags.whereType<String>().toList()`.

### interview
Patterns let me validate and destructure in a single step. For JSON I match a map pattern with typed fields, so the code only runs when the keys exist with the right types, and the variables come out typed with no casts. I remember that jsonDecode gives List of dynamic, so I match a plain List and convert it. For large models I still use generated fromJson code, and patterns for small or irregular payloads.

### task
1. `parseUser(json)` returns a record `(name:, age:, tags:)`, or `null` when the shape is wrong. It is valid when `json` is a map whose `'name'` is a non-empty String and whose `'age'` is an int of 0 or more. `'tags'` is optional: when it is a list, keep **only its strings**; when it is missing or not a list, use an empty list. It must never throw.
2. `describeEvent(event)` returns:
   - `'click at 3,4'` for `['click', 3, 4]`
   - `'key Enter'` for `['key', 'Enter']`
   - `'scroll down'` for `{'type': 'scroll', 'dy': 12}` and `'scroll up'` when `dy` is negative (`dy` may be an int or a double)
   - `'unknown'` for anything else.

### hints
1. The casts in the starter throw as soon as the input has another shape. A pattern does the same test without throwing: when it doesn't match, you simply get to the next case.
2. For parseUser, one case can match a map that has a tags list and another the same map without it. Conditions on the values go in a guard after the word when.
3. For the events, the first item of each list and the type in the map are constants in the pattern; the other parts are typed variables. The type num covers both int and double.
