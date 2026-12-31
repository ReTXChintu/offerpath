---
id: functions
title: "Functions, parameters and closures"
order: 4
minutes: 14
interviewWeight: 2
topics: [dart, functions, closures, named parameters, generics]
---

## step parameters
title: "Positional, optional and named parameters"
kind: code
lang: dart
check: lib
minutes: 7

### concept
JavaScript has one kind of parameter and uses an options object for the rest. Dart builds both into the signature:

```dart
// required positional
int add(int a, int b) => a + b;

// optional positional, in square brackets, with defaults
String pad(String text, [int width = 10, String fill = ' ']) => text.padLeft(width, fill);
pad('7');            pad('7', 3);            pad('7', 3, '0');

// named, in curly braces: optional unless marked required
Widget button({required String label, VoidCallback? onTap, bool primary = false}) { ... }
button(label: 'Save', primary: true);
```

Rules worth knowing:

- A named or optional parameter needs a **default value**, a **nullable type**, or (named only) **`required`**. Otherwise it could be missing and non-nullable at once, which Dart refuses.
- Default values must be **compile-time constants**.
- You can't mix optional positional and named parameters in one function.
- `=>` takes exactly **one expression** (`=> a + b`). For statements use a `{ }` body with `return`. There is no `=> { ... }` as in JS: that would be a set or map literal.
- A function name without `()` is a value, called a **tear-off**: `names.map(capitalize)`, `onPressed: _save`.

Flutter's style is named parameters for almost everything, which is why widget code reads like labelled data.

### interview
Dart has required positional parameters, optional positional ones in square brackets, and named ones in curly braces. Named parameters are optional unless they are marked required or have a default, and defaults must be compile-time constants. I use named parameters when a call has more than two or three arguments or any boolean, because the call site then documents itself, which is the Flutter convention.

### task
Give both functions the parameters these calls need:

1. `formatPrice(paise, {symbol, showPaise})` formats an amount held in paise (hundredths):
   - `formatPrice(129950)` is `'₹1299.50'`
   - `formatPrice(129950, showPaise: false)` is `'₹1299'`
   - `formatPrice(500, symbol: '$')` is `'$5.00'`
   - `symbol` defaults to `'₹'` and `showPaise` to `true`.
2. `joinNames(names, [separator, last])` joins names for a sentence:
   - `joinNames(['Asha'])` is `'Asha'`; an empty list gives `''`
   - `joinNames(['Asha', 'Ravi'])` is `'Asha and Ravi'`
   - `joinNames(['Asha', 'Ravi', 'Meera'])` is `'Asha, Ravi and Meera'`
   - `joinNames(['a', 'b', 'c'], ' / ', ' or ')` is `'a / b or c'`
   - `separator` defaults to `', '` and `last` to `' and '`.

### hints
1. The first function's extra parameters are passed by name, so they go in curly braces, each with its default. The second function's are passed by position, so they go in square brackets.
2. For the paise part, take the remainder after dividing by one hundred and pad it to two digits. Integer division gives the rupees.
3. For joinNames, handle zero and one name first. For more, join all but the last name with the separator, then add the last word and the last name.

## step closures
title: "Closures: a counter and memoize"
kind: code
lang: dart
check: lib
minutes: 7

### concept
A closure in Dart is what it is in JavaScript: a function that keeps the variables of the scope it was created in. Function types are written `ReturnType Function(ParameterTypes)`:

```dart
int Function() makeCounter() {
  var count = 0;            // lives as long as the returned function does
  return () => count++;
}
```

Two differences from JavaScript:

- A `for` loop gives each turn its **own** loop variable, so closures made in a loop each see their own value (JS `let` behaviour; there is no `var` trap).
- Functions can be **generic**: `R Function(A) memoize<A, R>(R Function(A) fn)` works for any argument and result type, and the types flow through.

`typedef` names a function type: `typedef Parser<T> = T Function(String text);`.

### interview
A closure is a function that captures variables from its surrounding scope and keeps them alive. I use it for private state without a class, for callbacks, and for wrappers such as memoize or debounce. In Dart every loop iteration gets a fresh loop variable, so closures created in a loop capture their own value.

### task
1. `makeCounter({start, step})` returns a function. Each call returns the current number and then moves on by `step`: with the defaults (`start` 0, `step` 1) the calls give `0`, `1`, `2`. **Two counters must not share state.**
2. `memoize(fn)` returns a function that calls `fn` only the **first time** it sees an argument, and returns the remembered result after that. A result of `null` must be remembered too.

### hints
1. The starter keeps the count in one variable outside the function, so every counter uses the same one. Where must the variable live so that each call to makeCounter gets its own?
2. For memoize, keep a Map from argument to result inside memoize, next to the returned function.
3. Looking a key up and comparing the result with null can't tell "not computed yet" from "computed, and the result was null". Ask the map whether it contains the key instead.
