---
id: collections
title: "Collections: List, Set, Map"
order: 3
minutes: 20
interviewWeight: 3
topics: [dart, collections, list, map, set, immutability, flutter]
---

## concept
Dart has three built-in collections, each with a literal:

```dart
final names = <String>['Asha', 'Ravi'];       // List<String>, like a JS array
final tags = <String>{'dart', 'flutter'};     // Set<String>
final ages = <String, int>{'Asha': 31};       // Map<String, int>, like a JS Map (any key type)
```

One trap: `{}` alone is an empty **Map**, not a Set. Write `<String>{}` for an empty set.

## step build-menu
title: "Collection if, collection for and spread"
kind: code
lang: dart
check: lib
minutes: 6

### concept
Inside a list, set or map literal you can write `if`, `for` and `...`:

```dart
final children = [
  const Header(),
  if (user.isAdmin) const AdminBadge(),          // one item, only when true
  if (cart.isEmpty) const EmptyCart() else const CartSummary(),
  for (final item in cart.items) CartRow(item),  // one item per loop turn
  ...footerLinks,                                // every item of another list
  ...?maybeMore,                                 // the same, and nothing when the list is null
];
```

This is why Flutter needs no JSX: a widget tree is a plain Dart expression, and these three forms cover what `&&`, the ternary and `.map()` do in React.

An `if` can add **several** items by spreading a list: `if (signedIn) ...[a, b]`.

### interview
Dart collection literals can contain if, for and spread elements. Collection if adds an element only when a condition holds, collection for adds one per iteration, and spread inserts another collection, with a null-aware form for a list that may be null. Flutter builds widget lists this way, so I rarely need to build a list step by step.

### task
`buildMenu` returns the menu entries, in this order:

1. `'Home'`, always;
2. one entry `'Pinned: <name>'` for each name in `pinned` (which may be `null` or empty);
3. when `signedIn`: `'Profile'`, and then `'Admin'` if `isAdmin` too. When not signed in: `'Sign in'`;
4. `'Help'`, always last.

Write it as **one list literal**.

### hints
1. Start with a literal that has only the two fixed entries, then put the others between them.
2. The pinned entries are one item per name: that is a loop inside the literal. A list that may be null needs a default before you loop over it.
3. The signed-in part adds two possible items, so spread a small inner list from the if, and give the if an else for the other case.

## step count-tags
title: "Map and Set: counting and ordering"
kind: code
lang: dart
check: lib
minutes: 7

### concept
**Map.** Reading a key that is not there gives `null`, so `map[key]` has the type `V?`:

```dart
final counts = <String, int>{};
counts['dart'] = (counts['dart'] ?? 0) + 1;                // default with ??
counts.update('dart', (n) => n + 1, ifAbsent: () => 1);    // or update
for (final MapEntry(:key, :value) in counts.entries) { }   // loop over pairs
```

A Map literal keeps **insertion order** (it is a `LinkedHashMap`), like a JS `Map`.

**Set.** No duplicates, fast `contains`, and `union`, `intersection`, `difference`. `list.toSet().toList()` removes duplicates and keeps the first of each.

**Sorting.** `list.sort(compare)` sorts **in place** and returns nothing. The compare function returns a negative number, zero or a positive one, as in JS. To sort a copy, copy first: `[...list]..sort(compare)`. The two dots are a **cascade**: do the call, then give back the list itself.

### interview
Reading a missing key from a Map returns null, so the value type is nullable and I either default it with double question mark or use update with ifAbsent. Map and Set literals keep insertion order. Sort works in place and returns void, so when I must not change the input I copy the list first and sort the copy, often with a cascade.

### task
1. `countTags(tags)` counts how often each tag appears. Tags are compared **trimmed and in lower case**, and blank tags are skipped: `[' Dart', 'dart', 'Flutter', ' ']` gives `{'dart': 2, 'flutter': 1}`.
2. `topTags(counts, n)` returns the names of the `n` most used tags: highest count first, and tags with the same count in alphabetical order. When there are fewer than `n` tags it returns them all. It must **not change** `counts`.

### hints
1. The starter crashes on the first tag: what does reading a key that is not in the map yet give you?
2. Clean each tag before you count it, and skip it when nothing is left.
3. For topTags, sort a list of the map's entries: compare the counts first, and only when they are equal compare the names. Then take the first n names.

## step immutable-update
title: "Change by copying, not in place"
kind: code
lang: dart
check: lib
minutes: 7

### concept
`final` does not protect a list: `final todos = <String>[]; todos.add('x');` is fine. So when you hand your list to someone, they can change it under you.

Two tools:

- **Copy to change.** `[...todos, 'new']`, `todos.where((t) => t != x).toList()`, `todos.map(f).toList()`, `[...todos]..sort()`.
- **Hand out a list nobody can change.** `List.unmodifiable(list)` makes a copy whose `add`, `remove` and `sort` throw `UnsupportedError`. (`const [...]` lists behave the same.) The protection is at **run time**: the type is still `List<String>`, unlike TypeScript's `readonly string[]`.

This matters most in Flutter state. Change detection there compares the old and the new object (`ValueNotifier`, Riverpod, Bloc with `Equatable`). If you `add` to the same list and emit it again, old and new are the same object, nothing looks changed, and the screen doesn't rebuild.

`where` and `map` return a lazy `Iterable`, not a List. Add `.toList()` when you need a list.

### interview
Final only fixes the variable, not the collection, so for state I never mutate a list in place: I build a new one with spread, where or map, because change detection in Flutter compares old and new objects and an in-place change looks like no change. When I expose a list from a class I return an unmodifiable copy so callers can't change my state behind my back.

### task
The starter changes the list it is given. Fix all three functions so that each one:

- leaves `todos` exactly as it was;
- returns a **new** list that **can't be changed** (adding to it throws `UnsupportedError`).

1. `addTodo(todos, todo)`: `todo` at the end.
2. `removeTodo(todos, todo)`: without that todo (the same list contents when it isn't there).
3. `sortedTodos(todos)`: sorted alphabetically, ignoring upper and lower case.

### hints
1. Each function in the starter calls a method that changes the list in place. Build a new list instead: spread, where, or a copy that you then sort.
2. To make the result unchangeable, wrap what you built with the List constructor that makes an unmodifiable copy.
3. For the sort, compare the lower-case forms of the two texts.
