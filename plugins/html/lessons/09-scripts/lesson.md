---
id: scripts
title: Loading scripts: defer, async and modules
order: 9
minutes: 12
interviewWeight: 3
topics: [html, javascript, performance, defer, async, script loading]
---

## concept
A bundler writes your `<script>` tags today, so it is easy to forget what they do. Interviewers ask because the answer explains two everyday things: why a script cannot find an element, and why a page stays blank while JavaScript downloads.

Scripts never run in these lessons' preview. Here you **read and predict**, then fix the tags.

## step order
title: Predict the order
kind: predict
answer: 1
minutes: 4

### concept
The HTML parser reads the file from top to bottom. What it does at a `<script src>` depends on two attributes:

| Tag | Download | Runs | Order |
|---|---|---|---|
| `<script src>` | parser **stops** and waits | at once, then parsing continues | source order |
| `<script defer src>` | in parallel with parsing | **after** the document is parsed, just before `DOMContentLoaded` | source order |
| `<script async src>` | in parallel with parsing | **as soon as it arrives**, pausing the parser | whichever arrives first |
| `<script type="module">` | in parallel | like `defer` | source order |

A plain script is **parser-blocking**: nothing after it exists yet when it runs, and nothing after it is shown until it has downloaded and run.

`defer` and `async` only work on scripts with a `src`. An inline classic script always runs where it stands.

### task
Each file logs its own name. All three are on a slow server.

```html
<head>
  <script src="a.js"></script>
  <script defer src="b.js"></script>
  <script async src="c.js"></script>
</head>
<body>
  <p>Hello</p>
  <script>console.log('inline');</script>
</body>
```

Which statement is **always** true?

### choices
1. The order is `a`, `b`, `c`, `inline`: scripts run in source order.
2. `a` runs first, `inline` runs before `b`, and `c` can run at any point after `a`.
3. `inline` runs first, because it needs no download.
4. `c` runs first, because async scripts have priority.

### why
The parser stops at `a.js` until it has run, so nothing else can come before it: the tags after it have not even been parsed. `b.js` is deferred, so it waits until the whole document is parsed, and the inline script is part of that parsing. `c.js` is async: it runs whenever its download finishes, which may be before `inline`, between `inline` and `b`, or after `b`. That unpredictability is why async is only for scripts nothing depends on.

## step too-early
title: Why is the element null?
kind: predict
answer: 2
minutes: 3

### concept
A script can only see the part of the document that has been parsed **before** it runs. This is the oldest bug in front-end development:

```html
<head>
  <script src="app.js"></script>   <!-- runs before <body> exists -->
</head>
<body>
  <div id="app"></div>
</body>
```

The old fixes were to put scripts at the end of `<body>`, or to wait for `DOMContentLoaded`. The modern fix is `defer` in the head: the download starts early, in parallel, and the script runs once the document is ready.

### task
`app.js` contains one line: `console.log(document.querySelector('#app'));`

```html
<head>
  <script src="app.js"></script>
</head>
<body>
  <div id="app"></div>
</body>
```

What does it log, and what is the best fix?

### choices
1. The div: the browser parses the whole file before it runs any script.
2. `null`. Fix: add `async` to the tag.
3. `null`. Fix: add `defer` to the tag (or load it as a module).
4. `undefined`. Fix: wrap the line in `setTimeout`.

### why
The script runs while the parser is still in the head, so `#app` does not exist yet and `querySelector` returns `null`. `defer` runs the script after the document is parsed, in source order, and starts the download early. `async` is not a fix: the script would run whenever it arrives, sometimes before the body and sometimes after, which makes the bug come and go. Modules are deferred by default.

## step loading
title: Fix the script tags
kind: code
lang: html
check: script
minutes: 5

### concept
Choosing between the two attributes:

- **`defer`** for your application code and anything it depends on. Deferred scripts keep their **source order**, so a library tag before your app tag still runs first.
- **`async`** for independent third-party scripts: analytics, ads, chat widgets. They run when ready, in any order, and nothing waits for them.
- **Both on one tag**: `async` wins in every modern browser, so the order guarantee is gone.
- **Neither**: only when the script must run before the page is drawn, which is rare (a tiny inline script that sets the theme to avoid a flash, for example).

When your HTML, CSS and JavaScript are on one server and fonts or an API are on another, `<link rel="preconnect" href="https://…">` lets the browser open that connection early.

### interview
A plain script blocks the HTML parser while it downloads and runs. Defer downloads in parallel and runs after parsing, in source order, so it is my default for application code. Async runs as soon as the file arrives, in no fixed order, so I use it only for independent scripts like analytics. Module scripts are deferred by default.

### task
This page loads three scripts in the head, all in the wrong way:

- `analytics.js` blocks the page while it downloads, although nothing depends on it;
- `vendor.js` blocks the page too;
- `app.js` is `async`, but it uses `vendor.js` and looks for `#app`, so it sometimes crashes.

Fix the three tags without moving them out of the head: `analytics.js` must not block and may run whenever it is ready; `vendor.js` and `app.js` must run after the document is parsed, with `vendor.js` first.

### hints
1. Which of the two attributes keeps the order of the tags? Two of the scripts depend on that order.
2. The analytics script is independent of everything. It can run the moment it arrives.
3. Check that no tag has both attributes. When both are present, the one that gives up the order wins.
