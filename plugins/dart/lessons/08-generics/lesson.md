---
id: generics
title: "Generics and bounded types"
order: 8
minutes: 15
interviewWeight: 2
topics: [dart, generics, type parameters, bounded types, result type]
---

## step bounded-generics
title: "A generic class and a bounded function"
kind: code
lang: dart
check: lib
minutes: 8

### concept
Generics look like TypeScript's: `class Box<T>`, `T first<T>(List<T> items)`. Two differences matter.

**1. Dart generics are reified.** The type argument still exists at run time, where TypeScript erases it:

```dart
final names = <String>['a'];
print(names is List<String>);   // true
print(names is List<int>);      // false: Dart really checks
print(names.runtimeType);       // List<String>
```

So `is List<String>` is a real test. It is also why a `List<dynamic>` from `jsonDecode` is not a `List<String>`, even when every item is a String.

**2. Bounds** limit what `T` can be, and let you use the bound's members:

```dart
T clampTo<T extends num>(T value, T low, T high) =>
    value < low ? low : (value > high ? high : value);     // `<` exists because T is a num
```

For "anything that can be ordered", the bound is `Comparable`. A detail that catches people: `int` is a `Comparable<num>`, not a `Comparable<int>`, so the bound `T extends Comparable<T>` rejects `int`. The bound that works for `int`, `double`, `String`, `DateTime` and your own classes is **`T extends Comparable<Object>`**.

Dart's generics are also **covariant**: a `List<int>` can be passed where a `List<num>` is expected. Reading is safe; adding a `double` through that `List<num>` view throws at run time.

### interview
Dart generics are reified, so type arguments are kept at run time and I can test "is List of String", unlike TypeScript where generics are erased. I bound a type parameter with extends when the code needs members of that type, for example T extends Comparable to sort or T extends num for arithmetic. Generic collections are covariant, which is convenient but means a wrong write is only caught at run time.

### task
1. Finish `Stack<T>`: `push(item)`, `pop()` (removes and returns the top item; throws a `StateError` when the stack is empty), the getter `peek` (the top item, or `null` when empty, without removing it), plus the `length` and `isEmpty` that are already there.
2. Finish `largest(items)`: the largest item by `compareTo`, or `null` for an empty list. Its bound is already written.

### hints
1. The private list holds the items. Push adds at the end; the top of the stack is the last item.
2. Pop must check for an empty stack first and throw the error the task names. The List class has a method that removes and returns its last item.
3. For largest, keep the best item so far in a nullable variable. Replace it when it is still null or when the next item compares greater than it.

## step result-type
title: "A generic Result type"
kind: code
lang: dart
check: lib
minutes: 7

### concept
Generics and sealed classes combine into a type you may be asked to write on a whiteboard: **`Result<T>`**, a value that is either a success holding a `T` or a failure holding a message. It replaces "throw and hope the caller remembers to catch" with a return type the caller can't ignore:

```dart
sealed class Result<T> { const Result(); }
final class Ok<T> extends Result<T> { const Ok(this.value); final T value; }
final class Err<T> extends Result<T> { const Err(this.message); final String message; }

final text = switch (parseAge(input)) {
  Ok(:final value) => 'Age $value',
  Err(:final message) => 'Invalid: $message',      // forget this case and it won't compile
};
```

A **generic method** has its own type parameter, on top of the class's. `map` turns a `Result<T>` into a `Result<R>`:

```dart
Result<R> map<R>(R Function(T value) f)
```

Inside the class, `switch (this)` works like any other sealed switch.

### interview
For failures that are expected, such as validation or a network call, I can return a sealed Result type with a success and a failure case instead of throwing. The caller must handle both cases because the switch is exhaustive, and generic methods like map let me transform the success value while a failure passes through unchanged. I keep exceptions for the truly unexpected.

### task
1. `map(f)`: an `Ok` becomes an `Ok` of `f(value)`; an `Err` stays an `Err` with the same message (but typed for the new value type).
2. `getOrElse(fallback)`: the value of an `Ok`, or `fallback` for an `Err`.
3. `parseAge(text)`: `Ok(age)` when the trimmed text is a whole number from 0 to 150. Otherwise an `Err` whose message is `'not a number'` or `'out of range'`.

### hints
1. Both methods are a switch over this, with one case per subtype. An object pattern binds the value or the message.
2. In map, the Err case builds a new Err from the old message: the old object has the wrong type argument for the result.
3. In parseAge, parse with the int method that returns null for bad input, then check the range, and wrap each outcome in the right subtype.
