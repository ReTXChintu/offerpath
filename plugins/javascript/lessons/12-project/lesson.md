---
id: project
title: "Mini project: a search box helper"
order: 12
minutes: 14
interviewWeight: 2
topics: [javascript, debounce, cache, race conditions, retry]
project: true
---

## concept
A search box that calls an API as you type is a favourite interview exercise, because it needs almost everything from this plugin: closures, debounce, promises, a cache, ordering problems, and retries. You build it in two steps.

## step search-box
title: Debounce and cache the search
kind: code
lang: javascript
check: script
minutes: 7

### concept
The plan for `createSearchBox({ api, onResults, wait })`:

1. `type(text)` is called on every key press. **Debounce** it, so the search runs `wait` ms after the user stops typing.
2. When it runs, **trim** the text. An empty query shows no results (`onResults([])`) and does not call the API.
3. Keep a **cache** (`Map` from query to results) in the closure. A query you have seen before is answered from the cache, without calling the API again.
4. Otherwise call `api(query)` (it returns a promise of an array), save the results in the cache, and call `onResults(results)`.

Everything lives in one closure: the timer and the cache are private to this search box, so two boxes on a page don't share them.

### interview
For a search-as-you-type box I debounce the input so the API is only called after the user pauses, skip empty queries, and cache results per query in a Map inside the closure so going back to an earlier query is instant and free. In React the same logic would sit in a custom hook.

### task
Write `createSearchBox({ api, onResults, wait = 300 })`. It returns `{ type(text) }` and behaves as in the plan above:

- debounced by `wait` ms (only the last text of a burst is searched);
- the query is the text trimmed; an empty query calls `onResults([])` without `api`;
- each distinct query calls `api` once at most; later searches for it use the cache;
- results go to `onResults(results)`.

### hints
1. Inside createSearchBox, keep two private things: the pending timer and a Map for the cache. Debounce the work exactly like in the closures lesson.
2. In the delayed work, handle the cases in order: empty query, cached query, then the API call, whose result goes into the cache and to onResults.

## step latest-only
title: Ignore stale answers, retry failures
kind: code
lang: javascript
check: script
minutes: 7

### concept
Two real-world problems remain.

**1. Stale responses (a race condition).** The user searches "re", then "react". The "re" request is slow and comes back **after** the "react" one. Without care, the old results overwrite the new ones. Fixes:

- give every request a number and remember the **latest** one; when a response arrives, show it only if it belongs to the latest request (the "latest only" guard);
- and/or cancel the old request with an `AbortController` (`fetch(url, { signal })`), which also saves bandwidth. Libraries like TanStack Query do both for you.

Even a stale response can still go into the cache: it is correct data, just not for the screen right now.

**2. Flaky network.** Retry a failed request with backoff (wait 100 ms, then 200 ms) before telling the user. If it still fails, show a plain message, but only if that search is still the latest.

### interview
Search boxes have a race condition: an older, slower response can arrive after a newer one and overwrite it. I tag each request and only render the response for the latest one, and I abort the older request with an AbortController. Failed requests are retried with backoff before I show an error, and stale errors are ignored too.

### task
Your solution from the last step is the starter. Add:

1. **Latest only**: `onResults` is called only for the most recent search. A response for an older query must not reach `onResults` (but it may fill the cache).
2. **Retry**: when `api` rejects, try again after 100 ms, then after 200 ms more (3 calls in all). If the third call fails too, call `onError('Search failed, try again')`, only if that search is still the latest.

`onError` is a new option next to `onResults`.

### hints
1. Keep a counter in the closure. Each search takes the next number; after the answer comes back, compare its number with the counter before calling onResults or onError.
2. Put the API call in a small async helper that loops up to three times with try and catch and waits with a timer promise between tries, doubling the wait.
