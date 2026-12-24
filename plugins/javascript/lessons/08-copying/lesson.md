---
id: copying
title: Destructuring, spread and copies
order: 8
minutes: 10
interviewWeight: 2
topics: [javascript, destructuring, spread, rest, structuredclone, deep copy]
---

## step destructuring
title: Destructuring with defaults, and rest
kind: code
lang: javascript
check: script
minutes: 5

### concept
**Destructuring** takes values out of objects and arrays into variables:

```js
const { name, age = 18 } = user;             // age defaults to 18 when it is undefined
const { address: { city } = {} } = user;     // nested, with {} when address is missing
const { password, ...safeUser } = user;      // rest: every other key, in a new object
const [first, , third = 0] = list;           // arrays by position, skip with a comma
function search({ q, page = 1 } = {}) { … }  // in parameters, with a default for the whole object
```

- A default is used only when the value is `undefined`, **not** when it is `null` (use `??` for that).
- **Rest** (`...`) collects "the rest" into a new object or array. It must come last.
- **Spread** (`...`) does the opposite: it expands an array or object into another one: `{ ...defaults, ...options }` (later keys win), `[...a, ...b]`, `Math.max(...nums)`.

### interview
Destructuring pulls values out of objects and arrays, with defaults that apply only to undefined. Rest collects the remaining keys or items, which is handy for removing a field like a password, and spread copies them into a new object or array, where later keys override earlier ones.

### task
Write `parseQuery(query)` for a list API. `query` may be missing. Return:

- `page` (default `1`) and `pageSize` (default `20`);
- `field` and `dir` from `query.sort` (defaults `'createdAt'` and `'desc'`; `sort` may be missing);
- `filters`: an object with **every other key** of `query`.

So `parseQuery({ page: 2, status: 'open', sort: { field: 'title' } })` returns `{ page: 2, pageSize: 20, field: 'title', dir: 'desc', filters: { status: 'open' } }`. Don't change `query`.

### hints
1. Destructure the parameter itself, with a default for the whole object so a missing query works.
2. The sort part is a nested pattern with its own default of an empty object; the filters are a rest element, which must come last.

## step deep-copy
title: Shallow vs deep copy (structuredClone)
kind: code
lang: javascript
check: script
minutes: 5

### concept
Spread (`{ ...obj }`, `[...arr]`) and `Object.assign` make a **shallow** copy: a new outer object, but nested objects and arrays are **shared** with the original. Change `copy.items[0].qty` and the original changes too.

For a **deep** copy, use `structuredClone(value)` (in all modern browsers and Node 17+). It copies nested objects, arrays, `Date`, `Map`, `Set`, and even circular references. It cannot copy functions or class instances' methods (it throws for functions; class instances come back as plain objects).

The old trick `JSON.parse(JSON.stringify(obj))` is worse: `Date` becomes a string, `undefined` and functions disappear, `Map` and `Set` become `{}`, and circular references throw.

### interview
Spread and Object.assign are shallow, so nested objects stay shared. For a real deep copy I use structuredClone, which handles Dates, Maps, Sets and cycles; the JSON trick turns Dates into strings and drops undefined, functions, Maps and Sets. Often an immutable update that copies only the changed path is better than a full deep copy.

### task
`editDraft(invoice)` makes a draft copy of an invoice for an edit form. The user may change anything in the draft, including the lines and the dates inside it, without touching the original.

Right now editing `draft.lines[0].qty` also changes the original. Make the copy deep. `issuedAt` must stay a real `Date` in the draft.

### hints
1. Which kind of copy does spread make? What happens to the lines array inside?
2. One built-in function makes a full deep copy and keeps dates as dates.
