# JavaScript interview questions

Short model answers. Say them in your own words. Each one is something you practised in the lessons.

### 1. What is the difference between var, let and const?
`var` is function scoped, hoisted and starts as `undefined`, and it can be redeclared. `let` and `const` are block scoped and stay in the temporal dead zone until their line runs, so using them early throws a ReferenceError. `const` stops reassignment of the variable but does not freeze the object it holds. I use `const` by default, `let` when the value changes, and never `var`.

### 2. What is hoisting?
Before code runs, declarations are created first. A `var` exists from the top of its function as `undefined`; a function declaration exists with its body, so it can be called before its line; `let`, `const` and classes are hoisted too but sit in the TDZ until their declaration runs.

### 3. What is a closure? Give a real use.
A function that remembers the variables of the scope where it was created, even after that scope has finished. Uses: private state (a counter, a module), factories, debounce and throttle, memoization, and React hooks, where an old closure can give a stale value.

### 4. Why does a for loop with var and setTimeout print the same number?
There is one `var` for the whole function, and the callbacks run after the loop ends, so they all read its last value. `let` creates a new binding per iteration, so each callback keeps its own value.

### 5. How does `this` work? How do arrow functions differ?
`this` is set by the call: a method call gives the object before the dot, a plain call gives `undefined` in strict mode, `new` gives the new object, and `call`, `apply` and `bind` set it explicitly. Arrow functions have no own `this`; they use the surrounding one, which is why they suit callbacks inside methods but not object methods.

### 6. What are call, apply and bind?
`call` and `apply` invoke a function once with a chosen `this` (apply takes the arguments as an array). `bind` returns a new function with `this` (and optionally some arguments) fixed, for example to pass a method as a callback.

### 7. Explain the prototype chain and how classes relate to it.
Each object links to a prototype; a missing property is looked up along that chain up to `Object.prototype`. Classes are syntax over prototypes: methods live once on `Class.prototype` and are shared, `extends` links the prototypes, and a subclass must call `super()` before using `this`.

### 8. Explain the event loop.
JavaScript runs on one thread. After the current synchronous code, the engine runs all microtasks (promise callbacks, code after `await`, `queueMicrotask`), then one macrotask (a timer, I/O or UI event), then microtasks again. So `Promise.resolve().then` runs before `setTimeout(fn, 0)`.

### 9. Microtask vs macrotask: when does it matter?
Microtasks run before anything else, so an endless chain of them, or a long loop, blocks timers, I/O and rendering. For heavy work I split it into chunks and yield with a macrotask like `setTimeout`, or move it to a worker.

### 10. What is a promise, and how does async/await relate to it?
A promise is an object for a future value: pending, then fulfilled or rejected once. `async` functions always return a promise and `await` pauses until a promise settles, so asynchronous code reads like synchronous code and errors are handled with try/catch.

### 11. Promise.all vs allSettled vs race vs any?
`all` resolves with all values in input order and rejects as soon as one fails. `allSettled` waits for every promise and reports each status. `race` settles with the first promise to settle, success or failure. `any` resolves with the first success and rejects with an AggregateError only if all fail.

### 12. Why is await inside a for loop slow, and what do you do instead?
Each iteration waits for the previous call, so independent calls run one after another. I start them together and wait with `Promise.all(items.map(...))`, or use a pool with a concurrency limit when there are many.

### 13. How do you add a timeout to a promise?
Race it against a timer that rejects, and clear the timer when the work wins. Race doesn't cancel the work itself; to really cancel a fetch I pass an AbortSignal, for example `AbortSignal.timeout(ms)`.

### 14. Debounce vs throttle?
Debounce runs once after the calls stop for a given time, with the last arguments: search boxes and autosave. Throttle runs at most once per interval while calls continue: scroll and mousemove handlers. Both are closures around a timer or a timestamp.

### 15. == vs ===?
`===` compares type and value without conversion. `==` coerces types first, with surprising results like `'' == 0` and `[] == false`. I always use `===`; the only common exception is `x == null` to check for null or undefined.

### 16. Shallow vs deep copy?
Spread and `Object.assign` copy only the top level, so nested objects stay shared. `structuredClone` makes a real deep copy and keeps Dates, Maps, Sets and cycles; the JSON trick loses Dates, `undefined`, functions, Maps and Sets.

### 17. Why does immutability matter in React?
React and most state libraries detect changes by reference. Mutating an object keeps the same reference, so nothing re-renders. I copy along the changed path with spread and map, keep unchanged objects as they are, and use `toSorted` or `toSpliced` instead of in-place methods.

### 18. How do you handle errors well?
Throw Error objects (with a stack), use small custom error classes so callers can branch with `instanceof`, wrap low-level errors with `{ cause }`, put cleanup in `finally`, return await inside try, and never leave a rejected promise unhandled because Node crashes on it.

### 19. What are generators and iterators used for?
An iterator has `next()` returning `{ value, done }`; an iterable has `Symbol.iterator`. Generators make iterators easily and are lazy: values are computed only when asked for, so they can model infinite sequences or paging through an API with `async function*` and `for await`.

### 20. How would you limit concurrency for 1,000 API calls?
A promise pool: start `limit` workers that each take the next index from a shared counter, await that call, store the result at its index, and continue until none are left; `Promise.all` over the workers resolves when all are done. Libraries like p-limit do the same.

### 21. How do you retry a failing request?
Retry only transient errors, with exponential backoff (100, 200, 400 ms…), a maximum number of attempts, and jitter so clients don't retry together. Throw the last error at the end, and make sure the request is idempotent.

### 22. What is a race condition in a search box and how do you fix it?
An older, slower response can arrive after a newer one and overwrite it. I tag each request and only render the latest one's response, and abort the old request with an AbortController; TanStack Query handles this for me in React apps.
