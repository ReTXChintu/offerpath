---
id: modules
title: ES modules and CommonJS
order: 7
minutes: 9
interviewWeight: 2
topics: [node, node.js, es modules, esm, commonjs, require, import]
---

## step esm-vs-cjs
title: What is different in an ES module?
kind: predict
minutes: 4
answer: 1

### concept
Node has two module systems:

| | **CommonJS** (CJS) | **ES modules** (ESM) |
|---|---|---|
| Syntax | `const x = require('x')`, `module.exports = …` | `import x from 'x'`, `export …` |
| When is a file which? | `.cjs`, or `.js` without `"type": "module"` | `.mjs`, or `.js` with `"type": "module"` in package.json |
| Loading | synchronous, at the line where `require` runs | parsed first, imports linked before any code runs; asynchronous |
| Top-level `await` | no | yes |
| `__dirname`, `__filename`, `require` | yes | **no**: use `import.meta.dirname`, `import.meta.filename` (Node 20.11+), or `createRequire` |
| Strict mode | only with `'use strict'` | always |
| Top-level `this` | `module.exports` | `undefined` |

Mixing them:

- ESM can `import` a CommonJS module: its `module.exports` becomes the default export.
- CommonJS could not `require()` an ES module for years (it threw `ERR_REQUIRE_ESM`); since Node 22.12 it can, as long as the module has no top-level `await`. In CommonJS, `await import('x')` always works.
- In ESM, `createRequire(import.meta.url)` gives you a `require` function for the odd CommonJS-only case (or for loading a JSON file the old way).

ESM is the standard for new code: it works in browsers too, and bundlers can tree-shake it because imports are static.

### interview
CommonJS uses require and module.exports and loads synchronously; ES modules use import and export, are linked before running, are always strict and allow top-level await. In ESM there's no require, __dirname or __filename, so I use import.meta.dirname, import.meta.filename or createRequire. ESM can import CommonJS, and recent Node can require synchronous ES modules. New projects use ESM with type module.

### task
This file is `report.mjs`. What happens when it runs?

```js
console.log(typeof this, typeof import.meta.dirname);
console.log(typeof __dirname);
```

### choices
1. It prints `object string`, then `string`
2. It prints `undefined string`, then `undefined`
3. It prints `undefined string`, then throws a ReferenceError
4. It throws a SyntaxError before printing anything

### why
In an ES module, top-level `this` is `undefined` and `import.meta.dirname` is a string. `__dirname` does not exist in ESM, but `typeof` of an undeclared name gives `'undefined'` instead of throwing.

## step esm-in-practice
title: Files next to your module, and a CommonJS library
kind: code
lang: javascript
check: script
minutes: 5

### concept
Two everyday ESM tasks:

**1. Read a file that sits next to your code.** A relative path like `'./settings.json'` passed to `readFile` is relative to the **current working directory** (where the process was started), not to your file. Start the app from another folder, and it breaks. Build the path from your module's own folder:

```js
import { join } from 'node:path';
const file = join(import.meta.dirname, 'settings.json');
```

(In CommonJS this was `__dirname`. In older ESM code you'll see `fileURLToPath(new URL('.', import.meta.url))`.)

**2. Use a CommonJS-only library.** Either `import lib from './lib.cjs'` (the exports become the default), or, when you need `require` itself, `const require = createRequire(import.meta.url)` from `node:module`.

### interview
Relative paths in fs calls resolve against the working directory, not the file, so in ES modules I build paths from import.meta.dirname, or from import.meta.url with fileURLToPath in older code. For CommonJS packages I either import them, getting module.exports as the default export, or make a require function with createRequire.

### task
Next to your module there is `settings.json` (`{"appName":"Offerpath","pageSize":20}`) and an old CommonJS file `legacy.cjs` that exports `{ version, slugify }`.

Write `async function loadSettings()` that resolves with the settings from `settings.json`, plus two more fields: `legacyVersion` (the `version` from `legacy.cjs`) and `slug` (`slugify(appName)`).

It must work even when the process was started from **another folder** (the check changes the working directory first).

### hints
1. Read the JSON file with a path built from your module's own folder, which import.meta gives you, not with a bare relative path.
2. For the CommonJS file, either import it at the top (its exports become the default import) or create a require function with createRequire from the node module package.
