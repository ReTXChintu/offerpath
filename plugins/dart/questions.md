# Dart interview questions

Short model answers. Say them in your own words, and talk about your own app where a question asks for experience. Each one is something you practised in the lessons.

### 1. What does "sound null safety" mean, and how is it different from TypeScript's strict null checks?
In Dart a type without a question mark can never hold `null`, and that is guaranteed at run time as well as at compile time. TypeScript checks the same thing while compiling, but a wrong cast, an `any` or an API response with another shape can still put `null` in a `string`. In Dart the only ways to get a null error are the places where I told the compiler to trust me: `!`, `late`, or a cast.

### 2. What do `?`, `!`, `??`, `?.` and `late` do?
`String?` is a type that may be null. `?.` reads through a value that may be null and gives null instead of failing. `??` gives a default when the left side is null. `!` asserts that a value is not null and **throws at run time** when it is, so every `!` is a possible crash. `late` promises that a non-nullable variable will be assigned before it is read (it throws `LateInitializationError` otherwise), and a `late final` field with an initializer is computed lazily, on first read.

### 3. Why doesn't a null check on a field promote it, and what do you do about it?
Flow analysis promotes local variables and parameters, because nothing else can change them between the check and the use. A public field could be reassigned by other code, or overridden by a getter in a subclass, so the check proves nothing. I copy the field into a local variable and check that. Since Dart 3.2, private final fields are promoted too.

### 4. `final` vs `const`?
`final` means assigned once, at run time, and the object it points to can still be mutated. `const` is a compile-time constant: deeply immutable and canonicalized, so two identical const values are the same object. A const list throws when you try to add to it. In a class, a constant is `static const`; an instance field can only be `final`.

### 5. `var` vs `dynamic` vs `Object?`?
`var` infers a static type once and keeps it. `dynamic` turns static checking off: any member access compiles and fails at run time with `NoSuchMethodError`, like `any` in TypeScript. `Object?` is the safe top type, like `unknown`: it accepts anything, but I must narrow it with `is` before I use it. I keep `dynamic` at the edges, such as raw JSON, and convert to real types early.

### 6. Scenario: a list in your state changes, but the screen doesn't rebuild. Why?
The list was changed in place (`add`, `sort`) and the same list object was emitted again. `ValueNotifier`, Bloc and Riverpod compare the new state with the old one, and the same object looks unchanged, so nothing rebuilds. The fix is to create a new list (`[...old, item]`, `where`, `map`) and a new state object with `copyWith`, and to give the state value equality so real changes are detected and equal states are skipped.

### 7. What are collection `if`, collection `for` and spread, and where do you use them?
They are elements inside a list, set or map literal: `if (cond) item`, `for (final x in xs) item`, `...other` and `...?maybeNull`. They let a widget's `children` list be one declarative expression, where React would use `&&`, a ternary and `.map()`.

### 8. Named constructor vs factory constructor?
A named constructor is another generative constructor: it always creates a new instance of exactly this class, and sets final fields in its initializer list. A `factory` is a function that returns an instance, so it can run code first, validate, return a cached object, or return a subclass. I use named constructors like `Money.zero()` for alternative ways to build, and factories for `fromJson`, parsing and caching.

### 9. Why must you override `hashCode` when you override `==`?
Sets and maps find an object by its hash code first and compare with `==` only inside the same bucket. The contract is that equal objects have equal hash codes. With only `==` overridden, two equal objects usually get different hash codes: a Set keeps both and a Map lookup with an equal key finds nothing. I build the hash from the same fields as the equality, with `Object.hash`.

### 10. `extends` vs `implements` vs `with`?
`extends` inherits code and type from one superclass. `implements` takes only the interface of a class, so I write every member myself, which is how I make a fake for a test. `with` applies a mixin: reusable code for classes that are not related by inheritance, optionally limited with `on` to classes of a certain type, in which case the mixin may call `super`. Every class has an implicit interface, so there is no `interface` keyword, only the `interface class` modifier.

### 11. What is an extension method, and what are its limits?
It adds methods or getters to an existing type without subclassing it. It is resolved at compile time from the static type, so it doesn't work on `dynamic`, can't be overridden at run time, can't add fields, and never replaces a member the type already has. It only applies where its file is imported.

### 12. What did Dart 3 add?
Records (lightweight immutable tuples with value equality, for returning several values), patterns (destructuring and shape checks in `switch`, `if-case` and declarations), switch expressions, sealed classes with exhaustiveness checking, and class modifiers (`sealed`, `final`, `base`, `interface`, `mixin class`). Dart 3 also made sound null safety mandatory.

### 13. What is a sealed class, and why use one for UI state?
A sealed class is abstract and its direct subtypes must be in the same library, so the compiler knows all of them and checks every switch for exhaustiveness. For state such as loading, data and error, each state is a subtype with its own fields. If I add a state later, every switch that doesn't handle it stops compiling, so a forgotten state can't reach users. I leave out `default`, because a default hides exactly that.

### 14. Scenario: you receive JSON from an API you don't control. How do you read it safely in Dart?
I treat the decoded value as `Object?`, never trust its shape, and validate at the boundary: for a model with many fields, generated `fromJson` code (`json_serializable` or `freezed`); for small or irregular payloads, a pattern such as `if (json case {'id': int id, 'name': String name})`, which checks keys and types and binds typed variables in one step. I remember that `jsonDecode` gives `List<dynamic>`, so I convert lists explicitly. Bad data becomes a clear error or a failure state, not a `TypeError` deep in the UI.

### 15. Explain Dart's event loop. What is the difference between the microtask queue and the event queue?
An isolate has one thread and one event loop. After the current synchronous code, the loop runs **all** microtasks (the code after an `await`, `then` callbacks, `scheduleMicrotask`), and then takes **one** event from the event queue (a timer, I/O, a tap, a frame), then microtasks again. So a microtask always runs before a zero-delay timer. `Future(() => ...)` goes to the event queue; `Future.microtask` goes to the microtask queue.

### 16. Scenario: the app freezes for half a second when a large JSON response is parsed. What do you do?
`async` doesn't help: parsing is CPU work and blocks the main isolate, so frames are dropped. I first measure to confirm it (DevTools' performance view). Then I move the decode and the model mapping to another isolate with `Isolate.run`, or `compute` in Flutter, and await the result. I check that the payload and result are plain data that can be sent between isolates, and I ask whether the response could be smaller (paging, fewer fields), since copying a huge result also costs time.

### 17. What is an isolate, and how is it different from a thread?
An isolate is a unit of execution with its own thread, event loop and memory heap. Isolates share no mutable state: they exchange messages, which are copied or transferred, so there are no locks and no data races. Threads in other languages share memory and need synchronisation. Top-level variables are separate per isolate. Isolates are for CPU-bound work, not for I/O, which is already non-blocking.

### 18. `Future.wait` vs awaiting in a loop?
Awaiting in a loop runs the calls one after another, so the total time is the sum. For independent calls I start them all and await `Future.wait`, which returns the results in input order and fails as soon as one fails; the total is the slowest call. For a fixed set of calls with different types I use the record form, `(a(), b()).wait`.

### 19. Single-subscription stream vs broadcast stream?
A single-subscription stream allows one listener in its lifetime and buffers events until that listener arrives; it suits one piece of data read in order, such as a file or an HTTP response. A broadcast stream allows any number of listeners and doesn't buffer, so a late listener misses earlier events. Listening twice to a single-subscription stream throws "Stream has already been listened to". `async*` functions and the default `StreamController` are single-subscription.

### 20. Scenario: after leaving a screen you see "setState() called after dispose()" and memory grows. What is wrong?
Something the screen started is still alive and still calls back: a stream subscription that was never cancelled, a `Timer`, an animation or text controller, a listener on a `ChangeNotifier`, or an awaited request that finishes after the screen is gone. I cancel subscriptions and timers and dispose controllers in `dispose()`, remove listeners I added, and after an `await` I check `mounted` before calling `setState`. For requests I also ignore results that are no longer wanted.

### 21. Scenario: a search field calls the API on every key press, and sometimes old results replace newer ones. How do you fix both?
Two separate problems. Too many calls: debounce the input, so a search runs only after about 300 ms without typing, and skip queries that are too short or the same as the last one. Out-of-order answers: debouncing doesn't prevent a slow earlier request from finishing after a later one, so I tag each request (a generation counter) or cancel the previous one, and ignore any answer that is not for the latest query. I model the result as sealed states (idle, loading, results, failure) and never emit after dispose.

### 22. `Exception` vs `Error`? When do you catch each?
An `Exception` is a failure the program should expect and handle: bad input, a timeout, no network. An `Error` is a bug: a wrong argument, a state that should be impossible, a failed null check. I catch specific exception types with `on`, and let errors surface so they get fixed. A bare `catch (e)` takes both, so I avoid it except at the top level, where I log and report.

### 23. Why do `const` constructors matter in Flutter?
A const constructor allows compile-time constant instances, and identical constants are canonicalized to one object. A `const` child widget is therefore the same instance on every rebuild of its parent, so Flutter can skip rebuilding that subtree, and no new objects are allocated. It needs all-final fields and constant arguments.

### 24. How does `ChangeNotifier` work, and how does `ValueNotifier` differ?
`ChangeNotifier` is the observer pattern: a list of callbacks, `addListener` and `removeListener`, and `notifyListeners()`, which calls each of them. `ValueNotifier<T>` holds one value and notifies only when a new value is not equal to the old one, which is why mutating an object in place and assigning it again does nothing. Widgets listen through `ListenableBuilder` or `ValueListenableBuilder`, and I dispose notifiers with their owner.
