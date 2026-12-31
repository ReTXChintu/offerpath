---
id: null-safety
title: Sound null safety
order: 1
minutes: 16
interviewWeight: 3
topics: [dart, null safety, flutter, late, required]
---

## concept
You know `strictNullChecks` in TypeScript. Dart has the same idea, with one big difference: it is **sound**. In TypeScript a wrong `as` cast, an `any` or a bad API response can put `null` into a `string` and nothing stops it. In Dart, if a variable has type `String`, it holds a `String` at run time, always. The compiler and the runtime both enforce it, so a "null is not an object" crash can only come from a place where you told Dart "trust me" (`!`, `late`, a cast).

This plugin runs your code on **your own Dart SDK** (the one that comes with Flutter is fine). Every check is real Dart.

## step flow-analysis
title: "String, String? and what the compiler promotes"
kind: predict
minutes: 4
answer: 2

### concept
| Type | Can hold `null`? | You can call `.length` on it? |
|---|---|---|
| `String` | no | yes |
| `String?` | yes | not until Dart knows it is not null |

Dart follows your `if` and `return` statements. This is called **flow analysis**. After a null check, the variable is **promoted** from `String?` to `String` for the rest of that path:

```dart
int length(String? name) {
  if (name == null) return 0;
  return name.length;        // name is String here
}
```

Promotion works for **local variables and parameters**. It does **not** work for a public field of a class, because something else could change the field between your check and your use (another method, or a subclass that turns the field into a getter). The fix is to copy the field into a local variable first, and check that.

(Since Dart 3.2, a field that is both **private and final** is promoted too, because nothing can change it.)

### interview
Dart's null safety is sound: a non-nullable type can never hold null at run time, which TypeScript can't promise. A type with a question mark can be null, and I can't use it until flow analysis has promoted it, for example after a null check with an early return. Promotion works on locals and parameters, not on public fields, because a field could change between the check and the use, so I copy the field into a local first.

### task
Which line does the compiler refuse?

```dart
class User {
  String? nickname;
}

int a(String? name) {
  if (name == null) return 0;
  return name.length;                 // line A
}

int b(String? name) {
  return name?.length ?? 0;           // line B
}

int c(User user) {
  if (user.nickname != null) {
    return user.nickname.length;      // line C
  }
  return 0;
}
```

### choices
1. Line A
2. Line B
3. Line C
4. None of them: all three compile

### why
A is promoted by the early return. B never needs promotion: `?.` gives `null` when `name` is null, and `??` replaces that null with `0`. C fails: `nickname` is a public field that can be reassigned, so the check proves nothing about the next read. Copy it first: `final nick = user.nickname; if (nick != null) return nick.length;`.

## step display-name
title: "?., ?? and why ! is a last resort"
kind: code
lang: dart
check: lib
minutes: 6

### concept
The null-aware operators, side by side with TypeScript:

| Dart | Meaning | TypeScript |
|---|---|---|
| `a?.b` | `b` of `a`, or `null` when `a` is null | `a?.b` |
| `a ?? b` | `a`, or `b` when `a` is null | `a ?? b` |
| `a ??= b` | assign `b` only when `a` is null | `a ??= b` |
| `a!` | "I promise `a` is not null", **throws** when it is | `a!` (no check at all) |
| `[...?list]` | spread a list that may be null | none |

The important one is `!`. In TypeScript `a!` only silences the compiler. In Dart it is a **runtime check**: when `a` is null, the app throws `Null check operator used on a null value`. Every `!` is a place your app can crash, so reach for `?.`, `??` or a null check first. Use `!` only when you know something the compiler cannot.

### interview
I handle nullable values with the null-aware operators: question-dot to read through a value that may be null, and double question mark for a default. The bang operator is a runtime assertion in Dart, not just a compiler hint as in TypeScript, so it throws when the value is null. I treat every bang as a possible crash and prefer a null check or a default.

### task
The starter crashes when a name is `null`. Make both functions safe, **without `!`**:

1. `displayName(first, last)` joins the names that are present with one space. Each name is trimmed first, and a name that is `null` or blank counts as missing. With no names at all it returns `'Anonymous'`.
2. `nameLength(name)` is the length of the trimmed name, and `0` for `null`.

### hints
1. Each bang in the starter throws as soon as its value is null. Which operator reads through a null instead, and which one supplies a default?
2. For displayName, turn each name into a trimmed text (an empty text when it is null), keep the ones that are not empty, and join what is left. An empty result means there was no name.

## step late-and-required
title: "required, late and lazy fields"
kind: code
lang: dart
check: lib
minutes: 6

### concept
Two more words you see in every Flutter file.

**`required`** marks a named parameter that the caller must pass. Named parameters are optional by default, so without `required` (or a default value) a non-nullable one would not compile:

```dart
class Job {
  Job({required this.title, this.company});   // title must be passed, company may be left out
  final String title;
  final String? company;                      // left out means null
}
```

**`late`** says "this non-nullable variable gets its value later, before anyone reads it". It has two uses:

1. **Set later**: `late final Database db;` assigned in an `init()` method. If something reads it first, Dart throws `LateInitializationError`. Like `!`, it moves a compile-time check to run time, so use it when you can really guarantee the order (Flutter's `initState` is the classic case).
2. **Lazy**: `late final String slug = makeSlug(title);` with an initializer. The initializer does **not** run when the object is created. It runs the **first time the field is read**, and the result is kept. It may use `this`, which a normal field initializer cannot.

To use a nullable **field**, copy it into a local variable first, so Dart can promote it (the last step explained why).

### interview
Required marks a named parameter the caller must pass. Late tells the compiler a non-nullable variable will be assigned before it is read, and reading it too early throws LateInitializationError, so it is a promise I must be able to keep. A late final field with an initializer is lazy: it is computed on first read and cached, which is handy for expensive values.

### task
`Article` works, but wastes work and crashes:

1. `slug` is worked out in the constructor, even when nobody reads it. Make it **lazy**: `makeSlug` runs the first time `slug` is read, and only once.
2. `byline` crashes when there is no author. It must return `'by Asha'` for the author `' Asha '` (trimmed), and `'Unknown author'` when `author` is `null`. Don't use `!`.

Keep `makeSlug` and `slugCalls` as they are: the checks use them to count the calls.

### hints
1. A field with an initializer normally runs it when the object is created. One keyword in front of the field delays that until the first read.
2. Once slug is lazy, the constructor no longer needs to set it.
3. For byline, copy the author field into a local variable, check that for null, and return early. After the check the local is a plain String.
