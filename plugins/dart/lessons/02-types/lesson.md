---
id: types
title: "Variables and types: final, const, var, dynamic, Object?"
order: 2
minutes: 11
interviewWeight: 3
topics: [dart, final, const, dynamic, type system]
---

## step final-vs-const
title: final is set once, const is frozen at compile time
kind: predict
minutes: 4
answer: 0

### concept
| | Reassign? | Value known | The object itself |
|---|---|---|---|
| `var x = 1;` | yes | at run time | mutable; the type is inferred (`int`) and then fixed |
| `final x = load();` | no | at **run time**, set once | still **mutable** |
| `const x = [1, 2];` | no | at **compile time** | **deeply immutable**, and identical constants are one shared object |

Coming from JavaScript: Dart's `final` is JavaScript's `const` (one assignment, and the object can still change). Dart's `const` has no JavaScript twin: the whole value is built by the compiler, so it can only contain literals, other constants and `const` constructor calls. `const now = DateTime.now();` does not compile.

Two things follow from "built by the compiler":

- A const list, map or set **can't be changed**. `add` throws `UnsupportedError` at run time (there is no compile error, because the type is still `List<int>`).
- Two equal constants are **canonicalized**: the compiler makes one object and reuses it. `identical(const [1], const [1])` is `true`. Flutter depends on this, as a later lesson shows.

Inside a class, a compile-time constant is written `static const`. A plain field can be `final`, not `const`.

### interview
Final means the variable is assigned once, at run time, and the object it points to can still be mutated. Const is a compile-time constant: the value is deeply immutable and canonicalized, so two identical const values are the same object in memory. I use final by default and const wherever the value is known at compile time, which in Flutter also lets the framework skip rebuilding const widgets.

### task
What does this print?

```dart
void main() {
  final a = [1, 2];
  final b = [1, 2];
  const c = [1, 2];
  const d = [1, 2];

  a.add(3);

  print(identical(a, b));
  print(identical(c, d));
  print(a.length);
}
```

### choices
1. `false`, `true`, `3`
2. `true`, `true`, `3`
3. `false`, `false`, `3`
4. `false`, `true`, then an error, because `a` is final

### why
`a` and `b` are two lists made at run time, so they are different objects even with the same items. `c` and `d` are the same compile-time constant, so there is only one object. `final` only stops `a = ...`; the list itself can grow, so its length is 3. (`c.add(3)` would throw `UnsupportedError`.)

## step describe-value
title: "dynamic turns checking off, Object? keeps it on"
kind: code
lang: dart
check: lib
minutes: 7

### concept
Three ways to say "I don't know the type yet":

| Dart | TypeScript | What you can do with the value |
|---|---|---|
| `var x = 5;` | `let x = 5` | it is an `int` from now on; only the word is short |
| `dynamic x` | `any` | **anything compiles**: `x.foo()` is only checked at run time, and throws `NoSuchMethodError` when `foo` isn't there |
| `Object? x` | `unknown` | nothing, until you test it. `Object` is the same without `null` |

Use `Object?` when a value can be anything (decoded JSON, a caught error, a route argument). Then narrow it:

```dart
if (value is String) {
  print(value.length);    // promoted to String inside the if
}
final n = value as int;   // a cast: throws a TypeError when it is not an int
```

`is` tests and promotes; `as` asserts and throws. Prefer `is`.

Numbers: `int` and `double` are both `num`. `7 / 2` is `3.5` (always a double), `7 ~/ 2` is `3` (integer division). `int.tryParse('x')` gives `null` instead of throwing.

### interview
Dynamic switches static checking off, like any in TypeScript, so mistakes show up as NoSuchMethodError at run time. Object with a question mark is the safe top type, like unknown: it accepts every value including null, but I must narrow it with an "is" check before using it, and the check promotes the variable. I keep dynamic for the edges, such as raw JSON, and narrow it to real types as early as I can.

### task
The starter takes `dynamic` and calls `.length` on everything, so it only works for text. Rewrite both functions to take **`Object?`** and test the type:

1. `describe(value)` returns:
   - `'nothing'` for `null`
   - `'int 42'` for an int, `'double 2.5'` for a double
   - `'yes'` or `'no'` for a bool
   - `'text of 5 chars'` for a String (its length)
   - `'list of 3'` for any List (its length)
   - `'something else'` for anything else
2. `toInt(value)` returns an int as it is, a double rounded to the nearest int, a String parsed as an int (`0` when it is not a number), and `0` for anything else.

### hints
1. Change the parameter type first. The compiler then refuses every use of the value that has not been tested, which shows you where a type test is needed.
2. Test with the word is, one type per branch. Inside the branch the value already has that type, so no cast is needed.
3. In toInt, text that is not a number must give zero. The int class has a parse method that returns null instead of throwing, and a null can be replaced by a default.
