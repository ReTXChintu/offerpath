---
id: classes
title: "Classes, constructors and equality"
order: 5
minutes: 18
interviewWeight: 3
topics: [dart, classes, constructors, factory, equality, hashCode]
---

## step money
title: "Constructors: named, factory, const, initializer lists"
kind: code
lang: dart
check: lib
minutes: 9

### concept
A Dart class in one picture:

```dart
class Point {
  // Generative constructor. `this.x` sets the field straight from the argument.
  const Point(this.x, this.y);

  // Named constructors: Dart has no overloading, so each extra way to build gets a name.
  const Point.origin() : x = 0, y = 0;            // the part after ":" is the initializer list
  Point.fromJson(Map<String, Object?> json)
      : x = json['x'] as int,
        y = json['y'] as int;

  // A factory is a function that returns an instance: it can check, cache or pick a subclass first.
  factory Point.parse(String text) {
    final parts = text.split(',');
    if (parts.length != 2) throw FormatException('Expected "x,y"', text);
    return Point(int.parse(parts[0]), int.parse(parts[1]));
  }

  final int x;
  final int y;

  int get sum => x + y;                            // a getter: read like a field
  Point operator +(Point other) => Point(x + other.x, y + other.y);

  @override
  String toString() => 'Point($x, $y)';
}
```

What is different from TypeScript:

- No `new` keyword needed, and no `public`/`private` words. A name starting with `_` is **private to its file** (its library), not to its class.
- **Initializer list**: runs before the constructor body, and is where `final` fields get computed values. It can also hold `assert(...)` checks.
- **`const` constructor**: allowed when every field is `final`. It lets callers write `const Point(1, 2)`, a compile-time constant.
- **Generative vs factory**: a generative constructor always creates a new object of exactly this class. A `factory` decides what to return, so it can validate first, return a cached object, or return a subclass. `fromJson` constructors are often factories.

### interview
Dart has no constructor overloading, so I use named constructors for other ways to build an object. Final fields are set with initializing formals or in the initializer list, which runs before the body. A factory constructor doesn't have to create a new instance: it can validate input, return a cached instance or a subclass, which is why fromJson and singletons use it. A const constructor needs all-final fields and allows compile-time constant instances.

### task
Finish the class `Money`, which holds an amount as a whole number of **paise**:

1. `const Money(paise)`: a const constructor.
2. `Money.zero()`: a named constructor for 0 paise, const too.
3. `Money.rupees(rupees, [paise = 0])`: a named constructor, `Money.rupees(12, 50)` is 1250 paise.
4. `factory Money.parse(text)`: `'1299.50'` and `'1299'` both work (surrounding spaces are ignored). Anything else (`'abc'`, `'12.5'`, `'1.2.3'`, `''`) throws a `FormatException`. The paise part must have exactly two digits.
5. A getter `rupees` (the whole rupees), an operator `+`, and `toString()` as `'₹1299.50'`.

### hints
1. The starter's constructor is not const and the other three are missing. A named constructor that only computes the field needs no body: set the field in the initializer list, or redirect to the main constructor.
2. In the factory, trim the text and split it at the dot. One part means no paise; two parts mean rupees and paise; anything else is a format error. Parse each part with the int method that returns null on bad input, and check the paise part's length.
3. For toString, pad the paise to two digits.

## step equality
title: "== and hashCode go together"
kind: code
lang: dart
check: lib
minutes: 9

### concept
By default two objects are equal only when they are **the same object**:

```dart
class Point { const Point(this.x, this.y); final int x, y; }

Point(1, 2) == Point(1, 2);       // false: two objects
{Point(1, 2), Point(1, 2)}.length // 2
```

(There is no `===` in Dart. `==` is a method you can override, and `identical(a, b)` is the "same object" test.)

For a value type you override `==`. Then you **must** override `hashCode` too. The rule: **equal objects have equal hash codes**. Hash-based collections (`Set`, `Map` keys) look at the hash code first, and only compare with `==` inside the same bucket. With `==` overridden and `hashCode` left alone, two equal points land in different buckets: the Set keeps both, and `map[Point(1, 2)]` finds nothing.

```dart
@override
bool operator ==(Object other) =>
    identical(this, other) || other is Point && other.x == x && other.y == y;

@override
int get hashCode => Object.hash(x, y);      // Object.hashAll(list) for a list of values
```

To make objects sortable, implement `Comparable<T>`: `compareTo` returns a negative number, zero or a positive one, and then `list.sort()` works with no argument.

In real projects this is generated or shortened: `Equatable`, `freezed`, or a **record** (next lessons), which has value equality built in.

### interview
The default equality in Dart is identity. For a value object I override the equals operator to compare fields and I always override hashCode with it, using Object.hash, because equal objects must have equal hash codes. If I forget hashCode, sets and map lookups break: two equal objects are treated as different keys. In apps I usually get this from Equatable, freezed or records instead of writing it by hand.

### task
`Version` already has `==`. Finish it:

1. Add the **`hashCode`** that must go with `==`, so a `Set` keeps one of two equal versions and a `Map` finds a value by an equal key.
2. Make it **sortable**: `Version` implements `Comparable<Version>`, comparing major, then minor, then patch, so `versions.sort()` works.
3. Add `factory Version.parse(text)`: `'1.20.3'` gives `Version(1, 20, 3)`. Text that is not three whole numbers separated by dots throws a `FormatException`.

### hints
1. Equal objects must give the same hash code. Build it from the same three fields that the equality compares; the Object class has a static helper that combines several values into one hash.
2. Add the Comparable interface to the class header, then write compareTo: compare the major numbers, and only if they are equal go on to minor, then patch. The int type has its own compareTo.
3. For parse, split at the dots, check there are exactly three parts, and turn each into an int with the method that returns null for bad input.
