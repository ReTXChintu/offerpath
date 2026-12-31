---
id: errors
title: "Errors and exceptions"
order: 9
minutes: 12
interviewWeight: 2
topics: [dart, exceptions, errors, try catch, finally]
---

## step try-order
title: "try, on, catch, finally"
kind: predict
minutes: 4
answer: 1

### concept
Dart can `throw` any object, but two families matter:

| Family | Means | Examples | What you do |
|---|---|---|---|
| **`Exception`** | something went wrong that the program should expect | `FormatException`, `TimeoutException`, `SocketException`, your own | **catch** it and recover |
| **`Error`** | a bug in the code | `ArgumentError`, `StateError`, `RangeError`, `TypeError`, a failed `assert` | **fix** the code; don't catch it |

The syntax has one part JavaScript lacks, `on`, which catches by type:

```dart
try {
  return int.parse(text);
} on FormatException catch (e) {      // only this type; `catch (e)` is optional
  log('bad number: ${e.message}');
  return 0;
} catch (e, stack) {                  // everything else, with its stack trace
  report(e, stack);
  rethrow;                            // throw it on, keeping the original stack
} finally {
  close();                            // always runs: success, caught or not caught
}
```

- A bare `catch (e)` catches **everything, bugs included**. Prefer `on SomeException`.
- `rethrow` keeps the original stack trace; `throw e` starts a new one.
- `finally` runs before the function really returns, even after a `return` in `try`.

### interview
Dart separates Exception, for failures I expect and handle such as bad input or a timeout, from Error, which signals a bug such as a wrong argument or a null check that failed. I catch specific exception types with "on", avoid a bare catch because it also swallows bugs, use rethrow to keep the stack trace, and put cleanup in finally because it runs on every path.

### task
What does this print?

```dart
int parse(String text) {
  try {
    return int.parse(text);
  } on FormatException {
    print('bad');
    return -1;
  } finally {
    print('done');
  }
}

void main() {
  print(parse('42'));
  print(parse('x'));
}
```

### choices
1. `42`, `done`, `bad`, `-1`, `done`
2. `done`, `42`, `bad`, `done`, `-1`
3. `42`, `bad`, `-1`, `done`
4. `done`, `42`, `bad`, `-1`, `done`

### why
`finally` runs after the `return` expression is worked out but **before** the value gets back to the caller. So for `'42'`: `done` first, then `main` prints `42`. For `'x'`: `int.parse` throws, the `on` block prints `bad` and prepares `-1`, `finally` prints `done`, and then `main` prints `-1`.

## step config-errors
title: "Your own exception, and catching only what you mean"
kind: code
lang: dart
check: lib
minutes: 8

### concept
Your own exception is a class that `implements Exception`. Give it the fields a caller needs, and a `toString` for logs:

```dart
class PaymentDeclined implements Exception {
  PaymentDeclined(this.reason);
  final String reason;
  @override
  String toString() => 'PaymentDeclined: $reason';
}
```

A good pattern at a boundary is to **translate** low-level exceptions into your own: catch the `FormatException` from `int.parse` and throw a `ConfigException` that says which setting was wrong. The caller then handles one type, and doesn't need to know how you parse.

Throw an **Error** for misuse by the programmer (`ArgumentError.value(...)`, `StateError('already closed')`), and an **Exception** for things the outside world does.

### interview
I define custom exceptions by implementing Exception, with fields that say what went wrong, and I translate low-level exceptions into domain ones at the boundary of a layer. When I catch, I name the type, so a bug such as a StateError still surfaces instead of being hidden by a fallback value.

### task
`ConfigException` is given. Fix the two functions:

1. `readPort(env)` reads `env['PORT']`:
   - missing: returns `8080`;
   - not a whole number: throws `ConfigException('PORT', 'must be a number')`;
   - outside 1 to 65535: throws `ConfigException('PORT', 'must be between 1 and 65535')`.
2. `guarded(body, fallback:, onDone:)` runs `body` and returns its result.
   - When `body` throws a **`ConfigException`**, it returns `fallback`.
   - **Any other error must not be caught**: it reaches the caller.
   - `onDone` is called **exactly once on every path**: success, fallback, or an error passing through.

### hints
1. In readPort, a missing key gives null: handle that before parsing. Then either catch the parse failure and throw your own exception, or use the parse method that returns null and throw when it does.
2. In guarded, the bare catch takes everything, bugs included. Name the one exception type you mean to handle.
3. The starter calls onDone only on success. There is a block that runs on every path out of a try: call it there, and only there.
