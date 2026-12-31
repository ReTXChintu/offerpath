---
id: flutter-dart
title: "The Dart behind Flutter state"
order: 13
minutes: 22
interviewWeight: 3
topics: [dart, flutter, state management, immutability, copywith, changenotifier, const]
---

## concept
Flutter interviews ask about `setState`, `ChangeNotifier`, Bloc or Riverpod. Under each of them is a small amount of plain Dart. This lesson writes that Dart by hand, with no Flutter needed, so you can explain what the framework does and not only how to call it.

## step copy-with
title: "Immutable state and copyWith"
kind: code
lang: dart
check: lib
minutes: 9

### concept
State objects in Flutter are **immutable**: every field is `final`, and a change means **a new object**. The reason is how a rebuild is decided. A `ValueNotifier`, a Bloc or a Riverpod provider compares the new state with the old one. If you change a field or add to a list in place, old and new are the same object, the comparison says "nothing changed", and the screen stays as it was.

The pattern has three parts:

```dart
class Settings {
  const Settings({this.dark = false, this.fontSize = 14});       // 1. final fields, const constructor
  final bool dark;
  final int fontSize;

  Settings copyWith({bool? dark, int? fontSize}) => Settings(    // 2. a copy with some fields replaced
        dark: dark ?? this.dark,
        fontSize: fontSize ?? this.fontSize,
      );

  @override
  bool operator ==(Object other) =>                              // 3. value equality (and hashCode)
      other is Settings && other.dark == dark && other.fontSize == fontSize;
  @override
  int get hashCode => Object.hash(dark, fontSize);
}
```

**The copyWith trap.** With `value ?? this.value`, passing `null` means "keep the old value". So a nullable field can never be set **back to null**: `state.copyWith(error: null)` changes nothing. The usual fix is to make that parameter a **function**: `String? Function()? error`. Leaving it out keeps the field; `error: () => null` clears it.

**Lists inside state.** Equality of two lists is identity, so compare the items yourself (Flutter has `listEquals`; the `collection` package has `ListEquality`). And never hand `copyWith` the old list after changing it in place.

Packages such as `freezed` and `equatable` generate all of this. An interviewer still expects you to know what they generate.

### interview
I keep state immutable: final fields, a const constructor, a copyWith method that returns a new object, and value equality with hashCode. State management compares old and new state to decide whether to rebuild, so mutating in place means no rebuild. One known trap is that copyWith with null-coalescing can't reset a nullable field to null, which I solve with a function parameter or a sentinel, or I let freezed generate it.

### task
Finish `CartState`:

1. `copyWith({items, coupon, loading})` returns a new state. A parameter that is left out keeps the old value. `coupon` is a **function**: `coupon: () => 'SAVE10'` sets it and `coupon: () => null` **clears** it.
2. `addItem(item)` returns a **new state** with the item at the end. The state it is called on, and its list, stay as they were.
3. `==` and `hashCode`: two states are equal when `coupon` and `loading` are equal and their `items` hold the same texts in the same order.

### hints
1. In copyWith, build a new CartState. For items and loading, take the argument when it is not null and the current field otherwise.
2. For coupon, the question is whether the function was passed at all. If it was, call it and use what it returns, even when that is null.
3. addItem must not add to the existing list. Make a new list from the old items plus the new one, and pass it to copyWith.
4. For equality, compare the two simple fields, then the lengths of the two lists, then the items one by one. Build the hash code from a hash of all the items and the two other fields.

## step value-notifier
title: "ChangeNotifier and ValueNotifier from scratch"
kind: code
lang: dart
check: lib
minutes: 9

### concept
Flutter's `ChangeNotifier` is the observer pattern in about twenty lines: a list of callbacks, and a method that calls them.

```dart
final counter = ValueNotifier<int>(0);
counter.addListener(() => print(counter.value));   // what ValueListenableBuilder does for you
counter.value = 1;                                 // prints 1
counter.value = 1;                                 // prints nothing: the value did not change
counter.dispose();
```

- **`ChangeNotifier`**: `addListener`, `removeListener`, `notifyListeners()`, `dispose()`. Your class extends it and calls `notifyListeners()` after it changes something.
- **`ValueNotifier<T>`**: a `ChangeNotifier` that holds one value and notifies only when the new value **is not `==`** to the old one. That is why changing a list in place and assigning the same list again does nothing.

A widget such as `ListenableBuilder` adds a listener when it appears and removes it when it goes away. Two details of a correct implementation:

- A listener may **remove itself** (or another listener) while the notification is running. Looping over the live list while it changes throws a `ConcurrentModificationError`, so loop over a **copy**.
- `dispose()` drops all listeners, so the notifier doesn't keep screens alive that are gone. Forgetting `removeListener` or `dispose` is the classic Flutter memory leak.

### interview
ChangeNotifier is a simple observer: it keeps a list of listener callbacks and notifyListeners calls each of them. ValueNotifier wraps a single value and only notifies when the new value is different by equality, so mutating an object in place and setting it again does not trigger a rebuild. Widgets subscribe through ListenableBuilder or ValueListenableBuilder, and I dispose notifiers and remove listeners to avoid leaks.

### task
Finish the two classes (the names are Flutter's own, written here in plain Dart):

1. `removeListener(listener)` removes that callback.
2. `notifyListeners()` calls every listener, in the order they were added. A listener that **removes itself** while being called must not break the others.
3. `dispose()` forgets every listener.
4. `ValueNotifier`'s `value` setter notifies **only when the value changes**.

### hints
1. A function can be looked up in a list like any other object, so the list's own remove method works for removeListener.
2. The loop in notifyListeners walks the same list that a listener may change. Walk a copy of the list instead.
3. In the setter, compare the new value with the current one first, and return early when they are equal.

## step const-widgets
title: "Why const constructors matter"
kind: predict
minutes: 4
answer: 0

### concept
A widget is an immutable description of a piece of UI, so its fields are `final` and its constructor is usually `const`. When you also **call** it with `const`, the instance is a compile-time constant, and equal constants are **one object** (canonicalized, lesson 2).

That gives Flutter a shortcut. When a parent rebuilds, Flutter compares each child widget with the one from the last build. A `const` child is **the very same object** as before, so Flutter knows at once that nothing below it changed and skips rebuilding that subtree. A non-const `Text('Hi')` is a new object on every build and has to be compared field by field and rebuilt.

```dart
// rebuilt and re-created on every build of the parent
Padding(padding: EdgeInsets.all(8), child: Text('Title'))

// created once, at compile time, and skipped on rebuilds
const Padding(padding: EdgeInsets.all(8), child: Text('Title'))
```

A `const` call needs a `const` constructor **and** arguments that are constants themselves. So a widget that shows a variable can't be const, but the fixed parts around it can. The lint `prefer_const_constructors` points these out.

### interview
A const constructor lets an object be created at compile time, and identical const instances are canonicalized to a single object. For widgets this means a const child is the same instance on every rebuild, so Flutter can skip rebuilding that subtree, and no new object is allocated. I make widget constructors const and use const wherever the arguments are constants.

### task
What does this print? (`Label` stands in for a widget.)

```dart
class Label {
  const Label(this.text);
  final String text;
}

void main() {
  final a = const Label('Hi');
  final b = const Label('Hi');
  final c = Label('Hi');
  final d = Label('Hi');

  print(identical(a, b));
  print(identical(c, d));
  print(identical(a, c));
}
```

### choices
1. `true`, `false`, `false`
2. `true`, `true`, `true`
3. `true`, `true`, `false`
4. `false`, `false`, `false`

### why
`a` and `b` are the same compile-time constant, so there is one object. `c` and `d` call the same constructor **without** `const`: each call makes a new object at run time, different from each other and from the constant. A `const` constructor only allows constants; the word `const` at the call site is what creates one.
