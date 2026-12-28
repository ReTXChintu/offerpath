---
id: loading-and-errors
title: Streaming, errors and not found
order: 4
minutes: 15
interviewWeight: 3
topics: [nextjs, streaming, suspense, loading.tsx, error.tsx, notfound]
---

## step loading-suspense
title: loading.tsx and Suspense streaming
kind: code
lang: tsx
check: script
minutes: 5

### concept
**Streaming** sends the HTML in pieces, in **one** HTTP response: the fast parts first, a fallback for the slow parts, then the slow parts replace their fallbacks when they are ready.

- **`loading.tsx`** in a folder wraps that segment's page in `<Suspense>` for you. It shows at once while the page's data loads, and during client navigation.
- For finer control, wrap one slow component in **`<Suspense fallback={…}>`** yourself. Each boundary streams on its own.

```tsx
import { Suspense } from "react";

<Suspense fallback={<p>Loading comments...</p>}>
  <Comments />          {/* an async Server Component */}
</Suspense>
```

Users see something fast, and one slow part doesn't block the whole page.

### interview
Streaming lets the server send the shell and the fallbacks first and the slow parts later, in the same response. loading.tsx is a shortcut for a Suspense boundary around the page; I add my own Suspense boundaries around slow components so they don't block the rest.

### task
The dashboard waits 800 ms for its stats, and `<SlowReviews />` waits 2 more seconds.

1. Fill in `loading.tsx` so it renders `<p>Loading dashboard...</p>`.
2. In `page.tsx`, wrap `<SlowReviews />` in a Suspense boundary with the fallback `<p>Loading reviews...</p>`.

### hints
1. One file is shown while the whole page loads; the other boundary goes around just the slow component. Which React component takes a fallback prop?
2. Make Loading return the paragraph with the exact text. Import Suspense from react and put SlowReviews inside it, with the reviews paragraph as the fallback.

## step not-found
title: notFound() and a real 404
kind: code
lang: tsx
check: script
minutes: 4

### concept
When data is missing, call **`notFound()`** from `next/navigation`. It stops rendering, sends **HTTP 404** and shows the nearest **`not-found.tsx`**:

```tsx
import { notFound } from "next/navigation";

const order = await getOrder(id);
if (!order) notFound();      // nothing below runs
```

`notFound()` and `redirect()` work by **throwing** a special error, so never call them inside a `try` whose `catch` swallows errors.

A page that just prints "missing" still answers **200**: search engines index it and monitoring never sees the problem.

### interview
For missing data I call notFound(), which throws, returns a real 404 status and renders the closest not-found.tsx. A page that only shows "not found" text still returns 200, which is wrong for SEO and monitoring.

### task
`/exercises/10-errors/notes/999` shows "(missing)" with status 200.

1. In `notes/[id]/page.tsx`, call `notFound()` when the note doesn't exist.
2. Fill in `notes/[id]/not-found.tsx` so it renders `<h1>Note not found</h1>`.

`/notes/1` must still work.

### hints
1. Which function from next/navigation stops rendering and gives a 404? Where does its custom page live?
2. Import notFound and call it right after getNote when the note is undefined. In not-found.tsx return the h1 with the exact text.

## step error-boundary
title: error.tsx, an error boundary
kind: code
lang: tsx
check: script
minutes: 5

### concept
**`error.tsx`** is a React **error boundary** for its segment: it catches errors thrown while rendering the page below it. It **must be a Client Component** (`"use client"`).

In Next 16 it receives `error` and **`retry()`**, which fetches and renders the segment again (`reset()` still exists, but `retry()` is preferred):

```tsx
"use client";
export default function Error({ error, retry }: { error: Error; retry: () => void }) {
  return <button onClick={() => retry()}>Try again</button>;
}
```

- In production, server error messages are hidden; you get a generic message and `error.digest` to find the server log.
- `error.tsx` doesn't catch errors in the **layout of the same folder**: the parent's `error.tsx` does, and `global-error.tsx` covers the root layout.
- Expected errors (validation) are **return values**, not thrown errors.

### interview
error.tsx is a client-side error boundary per route segment; it gets the error and a retry function. It doesn't catch errors in its own segment's layout, so the root layout needs global-error.tsx. Expected problems like validation I return as values instead of throwing.

### task
`/exercises/10-errors/boom` always throws. Fill in `app/exercises/10-errors/error.tsx`: a Client Component that shows `Something went wrong` in a heading and a `Try again` button that calls `retry()`.

In the browser, the dev overlay shows the error first; close it to see your boundary.

### hints
1. Error boundaries need state and events in the browser. What must the first line be, and which prop do you call to try again?
2. Add "use client" at the top, take error and retry from the props, and return a heading with the text and a button whose onClick calls retry.
