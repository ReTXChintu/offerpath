---
id: this
title: this and arrow functions
order: 3
minutes: 9
interviewWeight: 3
topics: [javascript, this, arrow functions, bind]
---

## step who-is-this
title: this depends on the call
kind: predict
minutes: 3
answer: 2

### concept
`this` is decided by **how a function is called**, not where it is written:

| Call | `this` is |
|---|---|
| `user.hi()` | `user` (the object before the dot) |
| `hi()` (a plain call) | `undefined` in strict mode (`globalThis` in old sloppy scripts) |
| `new User()` | the new object |
| `hi.call(obj)`, `hi.apply(obj)`, `hi.bind(obj)()` | `obj` |
| an arrow function | no own `this`: it uses the `this` of the code around it |

ES modules and classes are always in strict mode, so in modern code a plain call gives `undefined`.

The common trap: taking a method off its object (`const hi = user.hi`, or passing `user.hi` as a callback). The function no longer has an object before the dot, so `this` is lost.

### interview
this is set by the call site: a method call gives the object before the dot, a plain call gives undefined in strict mode, new gives the new object, and call, apply and bind set it explicitly. Arrow functions don't have their own this; they use the this of the surrounding scope, which is why they're handy for callbacks inside methods.

### task
This code runs as an ES module (strict mode). What happens?

```js
const user = {
  name: 'Asha',
  hi() { return 'Hi, ' + this.name; },
};
const hi = user.hi;
console.log(user.hi(), hi());
```

### choices
1. It prints `Hi, Asha Hi, Asha`
2. It prints `Hi, Asha Hi, undefined`
3. It throws a TypeError and prints nothing
4. It prints `Hi, Asha Hi, ` (an empty name)

### why
`user.hi()` works, but `hi()` is a plain call, so `this` is `undefined` and reading `this.name` throws a TypeError. The arguments of `console.log` are evaluated first, so nothing is printed at all.

## step lost-this
title: Fix a lost this: bind and arrows
kind: code
lang: javascript
check: script
minutes: 6

### concept
Two everyday ways `this` gets lost, and the fixes:

**1. A method passed as a callback.** `button.onClick(counter.click)` passes only the function. When the button calls it, there is no object before the dot.

- Fix A: bind once in the constructor: `this.click = this.click.bind(this);` `bind` returns a new function whose `this` is fixed forever.
- Fix B: make the method an arrow **class field**: `click = () => { … }`. The arrow takes `this` from the constructor, so it is always the instance.

**2. A normal `function` inside a method.** In `setTimeout(function () { this.tick(); }, 10)`, the inner function is called plainly by the timer, so `this` is `undefined`. Use an arrow function instead: it has no own `this` and uses the method's `this`.

`call` and `apply` call a function once with a given `this` (`apply` takes the arguments as an array). `bind` does not call it; it returns a new bound function.

When not to use arrows: object methods that need `this` (`{ hi: () => this.name }` does not see the object), and prototype methods you want to share between instances.

### interview
When I pass a method as a callback it loses its this, so I either bind it in the constructor or define it as an arrow class field. Inside a method, I use arrow functions for callbacks like setTimeout or array methods so they keep the method's this. call and apply invoke a function once with a chosen this; bind returns a new function with this fixed.

### task
`Clicker` has two bugs:

1. `const click = clicker.click; click();` throws, because `this` is lost. Make `click` work when it is passed around on its own.
2. `startAuto(times)` should click `times` times, one click every 100 ms, using `setTimeout`. Its callback loses `this` too.

Keep `click()` returning the new count.

### hints
1. For bug 1, the function stored on the instance must remember its object. One built-in method of every function returns a copy with this fixed; another option is an arrow class field.
2. For bug 2, look at the kind of function given to setTimeout. Which kind of function uses the this of the method it was written in?
