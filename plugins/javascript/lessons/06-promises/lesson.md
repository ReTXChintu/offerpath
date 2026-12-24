---
id: promises
title: Promises and async/await
order: 6
minutes: 22
interviewWeight: 3
topics: [javascript, promises, async/await, promise.all, promise.allsettled, promise.race, promise.any]
---

## step sleep-promisify
title: Make a promise: sleep and promisify
kind: code
lang: javascript
check: script
minutes: 5

### concept
A **promise** is an object for a value that arrives later. It is **pending** first, then settles once: **fulfilled** with a value or **rejected** with an error. After that it never changes.

You make one with `new Promise((resolve, reject) => { … })`. The function you pass runs **at once**. Call `resolve(value)` when the work succeeds and `reject(error)` when it fails.

```js
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
await wait(500);   // pauses this async function for 500 ms
```

Old Node APIs use **callbacks** in the "error first" style: `readFile(path, (err, data) => { … })`. **Promisify** wraps such a function so it returns a promise instead. Node has `util.promisify` built in, and most modules have a promise version (`fs/promises`), but interviewers like to ask you to write it.

`async`/`await` is nicer syntax over promises: an `async` function always returns a promise; `await` waits for one; errors become rejections and you catch them with `try`/`catch`.

### interview
A promise represents a future value and settles once, as fulfilled or rejected. I create one with the Promise constructor when I wrap a callback API, calling resolve on success and reject on error. promisify does this for any error-first callback function. With async/await the same code reads top to bottom and errors are handled with try/catch.

### task
Write two functions:

1. `sleep(ms)` returns a promise that resolves (with `undefined`) after `ms` milliseconds.
2. `promisify(fn)` takes a function whose **last** argument is an error-first callback `(err, value)`. It returns a new function that takes the other arguments and returns a promise: rejected with `err` when there is one, else fulfilled with `value`.

### hints
1. Both answers wrap work in the Promise constructor. For sleep, the timer's callback can be the resolve function itself.
2. For promisify, return a function that collects its arguments with rest syntax, then calls fn with them plus one more argument: your own callback that decides between reject and resolve.

## step parallel
title: Sequential vs parallel, and Promise.all
kind: code
lang: javascript
check: script
minutes: 5

### concept
A very common performance bug:

```js
for (const id of ids) {
  users.push(await fetchUser(id));   // waits for each one before starting the next
}
```

Three calls of 100 ms each take **300 ms**: they run one after another (**sequentially**). When the calls don't depend on each other, start them all first, then wait for all of them together:

```js
const users = await Promise.all(ids.map((id) => fetchUser(id)));   // about 100 ms
```

`Promise.all`:
- keeps the results **in the same order as the input**, not the order they finish;
- **fails fast**: when one promise rejects, `Promise.all` rejects at once with that error (the other calls keep running, their results are lost).

Run things one by one only when each step needs the previous result, or when you must limit how many run at the same time (a promise pool, in the interview tasks lesson).

### interview
await in a for loop runs the calls one after another, so independent requests are much slower than needed. I start them together with map and wait with Promise.all, which keeps the input order and rejects as soon as one fails. If I must limit concurrency, I use a pool, and if partial results are fine, allSettled.

### task
`loadUsers(ids, fetchUser)` returns a promise of the users, in the same order as `ids`. Each `fetchUser(id)` takes 100 ms.

It works, but loading 3 users takes 300 ms. Make it take about 100 ms by running the calls in parallel.

### hints
1. The starter waits for each call before it starts the next one. Start every call first.
2. Turn the ids into an array of promises with map, then wait for the whole array with one Promise method that keeps the order.

## step timeout
title: Promise.race: a timeout
kind: code
lang: javascript
check: script
minutes: 5

### concept
`Promise.race(promises)` settles **as soon as the first one settles**, fulfilled or rejected, with that result.

The classic use is a **timeout**: race the real work against a timer that rejects.

```js
const timer = new Promise((_, reject) =>
  setTimeout(() => reject(new Error('Timed out')), 5000));
const data = await Promise.race([fetchData(), timer]);
```

Two details that make a good answer:

- **Clear the timer** when the work wins (`clearTimeout` in a `finally`), so it doesn't keep the process alive or fire later for nothing.
- `race` does **not cancel** the slow work; it only stops waiting. To really cancel a `fetch`, pass an `AbortSignal` (`AbortSignal.timeout(5000)` does both in modern browsers and Node).

### interview
Promise.race settles with whichever promise settles first, so racing a request against a rejecting timer gives a timeout. I clear the timer when the request wins, and I remember race doesn't cancel the request; for real cancellation I pass an AbortSignal, for example AbortSignal.timeout.

### task
Write `withTimeout(promise, ms)`:

- it resolves with the promise's value when the promise settles first (and rejects with its error if it rejects first);
- if `ms` passes first, it rejects with an `Error` whose message is `Timed out after <ms> ms` (for example `Timed out after 200 ms`);
- it clears its timer when the promise wins.

### hints
1. Make a second promise that only rejects, from inside a timer, then race the two.
2. Keep the timer id so you can cancel it; a finally on the raced promise is a good place for that.

## step settled-any
title: Promise.allSettled and Promise.any
kind: code
lang: javascript
check: script
minutes: 6

### concept
The four combinators, side by side:

| | settles when | result |
|---|---|---|
| `Promise.all` | all fulfil, or the first rejects | array of values, or the first error |
| `Promise.allSettled` | all settle | array of `{ status: 'fulfilled', value }` or `{ status: 'rejected', reason }` |
| `Promise.race` | the first settles | that value or error |
| `Promise.any` | the first **fulfils** | that value; if **all** reject, an `AggregateError` with all the errors in `.errors` |

- Use **allSettled** when partial results are fine: a dashboard with five widgets should still show four when one API fails.
- Use **any** when you want the first success: the fastest of several mirrors or regions.

### interview
allSettled waits for every promise and reports each one's status, so I use it when partial success is acceptable, like a dashboard. any resolves with the first fulfilled promise and only rejects, with an AggregateError, if all of them fail, which fits trying several mirrors. all fails fast and race takes the first settled result, success or failure.

### task
Write two functions:

1. `summarize(promises)` waits for **all** of them and resolves with `{ ok, failed }`: `ok` holds the values of the fulfilled ones, `failed` the **messages** of the rejected ones' errors, both in input order. It never rejects.
2. `fastest(promises)` resolves with the value of the **first one that succeeds**, ignoring earlier failures. When all fail it rejects with an `Error` whose message is `All mirrors failed`.

### hints
1. For summarize, one combinator gives you each result's status. Split the results by that status into the two lists.
2. For fastest, one combinator skips failures until the first success. When everything fails it rejects with an AggregateError: catch that and throw your own error instead.
