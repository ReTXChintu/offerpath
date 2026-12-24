---
id: errors
title: Equality, coercion and errors
order: 9
minutes: 14
interviewWeight: 2
topics: [javascript, equality, coercion, error handling, try/catch]
---

## step equality
title: == vs === and type coercion
kind: predict
minutes: 4
answer: 0

### concept
`===` (strict equality) compares **type and value**, with no conversion. `==` (loose equality) first **converts** (coerces) the two sides to a common type, with rules that are hard to remember:

- `null == undefined` is `true`, and they equal nothing else with `==`.
- A string and a number: the string becomes a number (`'' == 0` is true, `'1' == 1` is true).
- A boolean becomes a number first (`true == 1`, `false == 0`).
- An object (an array too) becomes a primitive first (`[]` becomes `''`, so `[] == false` is true).
- `NaN` is not equal to anything, not even itself. Use `Number.isNaN(x)`.

Other coercion you meet every day: `+` with a string **joins** (`'5' + 1` is `'51'`), while `-`, `*`, `/` turn strings into numbers (`'5' - 1` is `4`). **Falsy** values are `false`, `0`, `-0`, `0n`, `''`, `null`, `undefined` and `NaN`; everything else is truthy, including `'0'`, `[]` and `{}`.

Rule: always use `===`. The one accepted exception is `x == null`, a short way to check for null **or** undefined.

### interview
=== compares type and value without conversion; == coerces the operands first, so things like an empty string equal zero. I always use strict equality, except sometimes x == null to catch both null and undefined. I also remember NaN isn't equal to itself, so I use Number.isNaN.

### task
What does this print?

```js
console.log(
  0 == '',
  null == undefined,
  null === undefined,
  '5' + 1,
  '5' - 1,
  [] == false,
  NaN === NaN,
);
```

### choices
1. `true true false 51 4 true false`
2. `false true false 51 4 false false`
3. `true true true 6 4 true false`
4. `true false false 51 51 true true`

### why
`''` becomes `0`; `null == undefined` is a special rule, but `===` sees two types; `+` with a string joins, `-` converts to numbers; `[]` becomes `''`, then `0`, and `false` becomes `0`; `NaN` never equals anything.

## step custom-error
title: Custom errors with a cause
kind: code
lang: javascript
check: script
minutes: 5

### concept
Always throw **`Error` objects**, never strings or plain objects: an `Error` has a `message`, a `name` and a **stack trace**, and `instanceof` checks work.

A **custom error class** lets callers tell errors apart:

```js
class ValidationError extends Error {
  constructor(message, field) {
    super(message);
    this.name = 'ValidationError';   // shows in logs and stack traces
    this.field = field;
  }
}
try { … } catch (err) {
  if (err instanceof ValidationError) showFieldError(err.field, err.message);
  else throw err;                    // don't swallow what you don't handle
}
```

When you catch a low-level error and throw a clearer one, keep the original with **`cause`** (ES2022): `throw new Error('Could not load profile', { cause: err })`. The log then shows both: what failed for the user, and the real reason underneath.

In a NestJS app, these map nicely to HTTP responses in an exception filter (`NotFoundError` → 404).

### interview
I throw Error objects, not strings, so there's a stack trace, and I use small custom error classes with a name and extra fields so callers can branch with instanceof, for example to map a NotFoundError to a 404. When I wrap a low-level error I pass it as cause, so the original reason isn't lost, and I rethrow errors I don't handle instead of swallowing them.

### task
1. Write `class NotFoundError extends Error`. `new NotFoundError('user', 7)` has the message `user 7 not found`, `name` `'NotFoundError'`, `status` `404`, and `resource` and `id` fields.
2. `findUser(users, id)` returns the user with that id from the array, or throws a `NotFoundError` for `'user'`.
3. `loadProfile(users, id)` calls `findUser` and returns `{ id, name }`. If anything throws, it throws a new `Error` with the message `Could not load profile <id>` and the original error as its `cause`.

### hints
1. In the constructor, build the message from the two arguments and pass it to the parent constructor first; set the other fields after that.
2. In loadProfile, wrap the work in try and catch; in the catch, create the new Error with a second argument, an options object holding the caught error.

## step async-finally
title: try/catch/finally with async code
kind: code
lang: javascript
check: script
minutes: 5

### concept
With `async`/`await`, normal `try`/`catch`/`finally` works for promises too:

```js
async function save(form) {
  setSaving(true);
  try {
    await api.save(form);            // a rejection jumps to catch
    showToast('Saved');
  } catch (err) {
    showError(err.message);          // handle it here, or rethrow
  } finally {
    setSaving(false);                // always runs: success, error, or return
  }
}
```

- `finally` runs whatever happens, so it is the right place for cleanup: hiding a spinner, closing a file, releasing a lock.
- A `try` only catches a rejection if you **`await`** inside it. `return promise` without `await` inside `try` lets the rejection escape the `catch`. Write `return await promise` there.
- A promise nobody handles becomes an **unhandled rejection**. In Node 15+ that crashes the process by default, which is good: it shows the bug.

### interview
With async/await I handle errors with try/catch, and I put cleanup like hiding a loader in finally because it runs on success and on failure. A try block only catches what is awaited inside it, so I return await inside try. Unhandled rejections crash Node by default, so every promise chain needs a handler somewhere.

### task
`loadWithSpinner(ui, load)` should:

1. set `ui.loading = true` and `ui.error = null`;
2. await `load()`; on success set `ui.data` to its value and return it;
3. if `load()` rejects, set `ui.error` to the error's message and return `null` (no rejection);
4. **always** end with `ui.loading = false`.

Right now a failing load leaves the spinner on forever and rejects.

### hints
1. Add a catch block that stores the message and returns null.
2. Move the line that turns loading off into the block that runs in every case.
