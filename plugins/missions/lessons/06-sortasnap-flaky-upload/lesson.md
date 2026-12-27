---
id: sortasnap-flaky-upload
title: Uploading from the wedding hall
order: 6
group: Sort-A-Snap
minutes: 15
interviewWeight: 2
topics: [problem solving, promises, retries]
---

## step mission
title: Uploading from the wedding hall
kind: code
lang: javascript
check: tests
medals: true
minutes: 15

### concept
**Promises and retries.** Split it: one function that is stubborn about **one** piece, and one line that runs it for all.

`return await` inside `try` matters. With a plain `return`, the promise leaves before it fails and your `catch` never sees it.

`Promise.all` starts nothing itself: `map` starts all of them, `all` waits and keeps the order.

### interview
Follow-ups to expect: wait longer between tries (backoff), and never more than N at a time.

### task
The hall’s Wi-Fi drops every few seconds. A guest’s photo is sent in pieces, and one failed piece currently ruins the whole upload.

Write `async upload(pieces, send)`. `send(piece)` returns a promise that may fail. Try each piece up to 3 times. Return the results in order. If a piece fails 3 times, throw its last error.

### hints
1. Forget the list for a moment. Can you write a function that sends **one** piece with three tries?
2. A `for` loop with `try { return await send(piece) } catch (e) { lastError = e }`. After the loop, throw.
3. For silver: `await` inside a loop waits for each piece. `Promise.all(pieces.map(sendWithRetry))` starts them all and keeps the order.

### why
The idea behind it: **promises and retries**.
