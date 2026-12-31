---
id: mixins-and-extensions
title: "Abstract classes, interfaces, mixins and extensions"
order: 6
minutes: 16
interviewWeight: 3
topics: [dart, mixins, interfaces, abstract classes, extension methods, oop]
---

## step interfaces-and-mixins
title: "extends, implements, with"
kind: code
lang: dart
check: lib
minutes: 9

### concept
Dart has no `interface` keyword, because **every class is also an interface**. Three words connect classes:

| Word | You get | How many |
|---|---|---|
| `extends` | the parent's code and its type | one class |
| `implements` | only the type: you must write **every** member yourself | many |
| `with` | a **mixin's** code and its type | many |

```dart
abstract class Shape {            // can't be created; may leave members without a body
  double get area;                // abstract: subclasses must provide it
  String describe() => 'area $area';   // and may share real code
}

class FakeApi implements Api { ... }   // a test double: same type, none of Api's code

mixin Timestamps {                // reusable code for unrelated classes
  DateTime created = DateTime.now();
}
class Post extends Entity with Timestamps, Likes { ... }
```

A mixin can say which classes it works on with **`on`**. Then it may call `super`, meaning "whatever the class I am mixed into does":

```dart
mixin Logged on Storage {
  @override
  void write(String key, String value) {
    print('write $key');
    super.write(key, value);      // the real write of the class below
  }
}
```

You have used this in Flutter: `class _MyState extends State<MyWidget> with SingleTickerProviderStateMixin`.

Dart 3 added **class modifiers** that say what other libraries may do with a class: `interface class` (implement only), `base class` (extend only), `final class` (neither), `sealed class` (a closed family, in the patterns lesson), `mixin class` (usable both ways). `abstract interface class` is the closest thing to a TypeScript interface.

### interview
Every Dart class defines an implicit interface. Extends inherits implementation from one superclass, implements takes only the contract so I write every member myself, which is how I make fakes for tests, and with applies mixins, which share code between classes that are not related by inheritance. A mixin can restrict itself with "on" to a type and then call super. Dart 3 adds modifiers like sealed, final and interface to control how a class is used outside its library.

### task
`Storage` is the interface. Two parts are not finished:

1. `MemoryStorage implements Storage` must keep the values in a `Map`: `read` returns the value written last for that key, or `null`.
2. The mixin `Logged on Storage` has a `log` list. Its `write` must add `'write <key>'` to `log` and **then let the class it is mixed into do the real write**.

`LoggedMemoryStorage` (a `MemoryStorage` with `Logged`) is already declared: when both parts work, it stores values **and** logs each write.

### hints
1. MemoryStorage needs a private Map field. Write puts the value in, read looks the key up: a missing key already gives null.
2. In the mixin, override write. After adding the line to the log, pass the call on with the word super, with the same arguments.
3. The mixin may call super only because of its "on Storage" part, which promises that the class underneath has a write.

## step extensions
title: "Extension methods"
kind: code
lang: dart
check: lib
minutes: 7

### concept
An **extension** adds methods and getters to a type you don't own, without subclassing or wrapping it:

```dart
extension StringCase on String {
  String get capitalized => isEmpty ? this : this[0].toUpperCase() + substring(1);
}

'dart'.capitalized;   // 'Dart'
```

Inside, `this` is the value, and you can call its members without writing `this.`.

How they really work (the interview part):

- They are **resolved at compile time, from the static type**. Nothing is added to the object. So they don't work on a `dynamic` value, and they can't be overridden like a real method.
- They can't add **fields** (only methods, getters, setters and operators), and they can't replace a member the type already has: the type's own member always wins.
- They only exist where the file that declares them is **imported**. That is the safe version of patching a prototype in JavaScript.
- They can be **generic** (`extension ListX<T> on List<T>`) and can even be written on a **nullable** type (`on String?`), so they can be called on `null`.

In Flutter you see them as `context.read<T>()`, `context.theme`, `8.w`, `'key'.tr()`.

(An **extension type**, Dart 3.3, is something else: a wrapper type that costs nothing at run time, such as an `UserId` around an `int`.)

### interview
Extension methods add functionality to an existing type without subclassing. They are static sugar: the compiler picks them from the variable's static type, so they don't work on dynamic, can't add fields and can't override existing members. I use them for small helpers on String, DateTime, BuildContext or Iterable, and I keep them in a file that has to be imported so they stay visible.

### task
Fill in the four extension members (the starter has them with wrong bodies):

1. `capitalized` on `String`: the first letter in upper case, the rest unchanged. `''` stays `''`.
2. `truncate(max)` on `String`: a text longer than `max` characters is cut to `max` characters with `'...'` added; a shorter one is returned as it is. `'Hello world'.truncate(5)` is `'Hello...'`.
3. `isBlank` on **`String?`**: `true` for `null`, `''` and text of only spaces.
4. `chunked(size)` on `List<T>`: the list in pieces of `size` items, the last piece shorter when needed. `[1, 2, 3, 4, 5].chunked(2)` is `[[1, 2], [3, 4], [5]]`. A `size` below 1 throws an `ArgumentError`.

### hints
1. Inside an extension the word this is the value itself, so String and List members can be called directly.
2. For isBlank, this may be null. Check for null first; after that, trim and test for empty.
3. For chunked, walk the list in steps of size and take a sublist each time. The end of each piece is the smaller of the list's length and the start plus size.
