---
id: scope
title: Scope, hoisting and the TDZ
order: 1
minutes: 16
interviewWeight: 3
topics: [javascript, scope, hoisting, var, let, const, tdz]
---

## step var-hoisting
title: var is hoisted (and starts as undefined)
kind: predict
minutes: 3
answer: 0

### concept
Before JavaScript runs a function, it first reads the whole function and creates its variables. This is called **hoisting**.

- A `var` is created at the top of its **function** and set to `undefined`. The `= 1` part stays where you wrote it.
- A **function declaration** (`function greet() {}`) is hoisted **with its body**, so you can call it before the line where it is written.
- A function **expression** (`var greet = function () {}`) is just a `var`: before its line it is `undefined`, and calling it throws `TypeError: greet is not a function`.

```js
console.log(count);   // undefined, not an error
var count = 5;
console.log(count);   // 5
```

### interview
Hoisting means declarations are created before the code runs. A var is hoisted to the top of its function and starts as undefined, so reading it early gives undefined instead of an error. Function declarations are hoisted with their body, so they can be called before their line, but a function expression stored in a var is only undefined until its line runs.

### task
What does this print?

```js
console.log(typeof hello, typeof bye);
var bye = function () { return 'bye'; };
function hello() { return 'hi'; }
```

### choices
1. `function undefined`
2. `function function`
3. `undefined undefined`
4. It throws a ReferenceError

### why
`hello` is a function declaration, hoisted with its body, so it is already a function. `bye` is a `var`: it exists, but is still `undefined` until its line runs.

## step tdz
title: let and const: the temporal dead zone
kind: predict
minutes: 3
answer: 3

### concept
`let` and `const` are **block scoped**: they live only inside the nearest `{ }` (an `if`, a loop, a function).

They **are hoisted too**, but they are not set to `undefined`. From the start of the block until their line runs, they are in the **temporal dead zone (TDZ)**. Touching them there throws a `ReferenceError`. Even `typeof x` throws in the TDZ.

```js
{
  // TDZ for `price` starts here
  console.log(price);  // ReferenceError: Cannot access 'price' before initialization
  let price = 10;      // TDZ ends here
}
```

Why is this good? A bug like "I used the variable before I set it" fails loudly at once, instead of quietly giving `undefined`.

Rule of thumb: use `const` by default, `let` when you must reassign, and never `var` in new code. (`let` and `const` came in ES2015.)

### interview
let and const are block scoped. They are hoisted, but they stay in the temporal dead zone until their declaration runs, so reading them early throws a ReferenceError instead of giving undefined. I use const by default, let when the value changes, and I don't use var in new code.

### task
What does this print?

```js
let name = 'outer';
function show() {
  console.log(name);
  let name = 'inner';
}
show();
```

### choices
1. `outer`
2. `inner`
3. `undefined`
4. It throws a ReferenceError

### why
Inside `show`, the inner `let name` is hoisted to the top of the function block, so `name` on the first line means the inner one, and it is still in the TDZ. The outer `name` is hidden (shadowed) for the whole block.

## step loop-closure
title: The var-in-a-loop bug
kind: code
lang: javascript
check: script
minutes: 5

### concept
This is one of the most asked JavaScript questions:

```js
for (var i = 0; i < 3; i++) {
  setTimeout(() => console.log(i), 0);
}
// prints 3, 3, 3
```

Why? There is only **one** `i` for the whole function, because `var` is function scoped. The callbacks run later, after the loop has finished, and by then `i` is 3. All three callbacks read the same `i`.

With `let`, each loop iteration gets its **own new `i`**. Each callback remembers its own copy, so you get 0, 1, 2. (Before ES2015, people fixed it with an IIFE, a function called at once, to make a new scope per iteration.)

### interview
With var there is one variable for the whole function, so callbacks created in a loop all see its last value. let creates a new binding for each iteration, so each callback closes over its own value. That's why the classic setTimeout loop prints 3, 3, 3 with var and 0, 1, 2 with let.

### task
`scheduleAll(n, report)` should schedule `n` timers. Timer number `k` must call `report(k)`, so `scheduleAll(3, report)` calls `report(0)`, `report(1)`, `report(2)`.

Right now every timer reports `n`. Fix it. Keep the timers: don't call `report` directly in the loop.

### hints
1. Ask yourself: how many `i` variables exist while this loop runs? One, shared by every timer.
2. A loop variable declared with `let` is a fresh variable in every iteration. Change only how `i` is declared.

## step const-is-not-frozen
title: const does not freeze objects
kind: code
lang: javascript
check: script
minutes: 4

### concept
`const` means the **variable** can't be reassigned. It does **not** make the **value** read-only:

```js
const cart = [];
cart.push('book');   // fine: we changed the array, not the variable
cart = [];           // TypeError: Assignment to constant variable.
```

To make an object read-only, use `Object.freeze(obj)`. In strict mode (ES modules and classes are always strict), writing to a frozen object throws a `TypeError`; in sloppy mode the write is silently ignored.

`Object.freeze` is **shallow**: it freezes the top level only. A nested object inside is still writable unless you freeze it too.

### interview
const only stops reassigning the variable; the object it points to can still change. To make an object immutable I use Object.freeze, which is shallow, so nested objects need their own freeze. In React and Redux we don't freeze, we just never mutate and always create new objects.

### task
Write `makeSettings(defaults)`. It returns a **frozen copy** of `defaults`:

- the returned object has the same keys and values;
- it is frozen, so writing to it throws (the code runs in strict mode);
- `defaults` itself is **not** frozen and not changed (the caller still owns it).

### hints
1. Two things are needed: a new object with the same keys, then a freeze on that new object only.
2. Make the copy with object spread, then pass the copy to the built-in that freezes an object. Return what it returns.
