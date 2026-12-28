---
id: rendering-and-caching
title: Rendering modes and caching
order: 7
minutes: 18
interviewWeight: 3
topics: [nextjs, ssr, ssg, isr, caching, use cache, revalidatetag, updatetag, cache components]
---

## step dynamic-and-isr
title: Static, dynamic and ISR
kind: code
lang: tsx
check: script
minutes: 6

### concept
This step uses the **classic model** (no `cacheComponents` flag), which most existing Next.js 13 to 16 apps use.

- **Static (SSG)**: the HTML is made at build time and reused for everyone. The default when the route reads no request data.
- **Dynamic (SSR)**: the HTML is made on every request. A route becomes dynamic when it uses a **request-time API**: `cookies()`, `headers()`, `searchParams`, `connection()`, a `fetch` with `cache: "no-store"`, or `export const dynamic = "force-dynamic"`.
- **ISR**: static, but rebuilt in the background after N seconds: `export const revalidate = 60`. The first visitor after that still gets the old page (stale-while-revalidate) and triggers the rebuild.
- **On demand**: `revalidatePath("/blog")` or `revalidateTag("posts", "max")` from a Server Action or a route handler (a CMS webhook, say).

```tsx
import { cookies } from "next/headers";

export default async function Page() {
  const theme = (await cookies()).get("theme")?.value;   // dynamic now
  return <p>Theme: {theme}</p>;
}
```

In **dev** every page renders on every request, so you can't see these modes there. `next build` prints the route table: `○` static, `ƒ` dynamic, `●` pre-rendered with generateStaticParams; an ISR page is `○` with a value in the Revalidate column.

### interview
Next.js renders a route statically at build time unless it uses request-time APIs like cookies, headers or searchParams, which make it dynamic. ISR keeps a page static but regenerates it in the background after the revalidate time, with stale-while-revalidate. I can also revalidate on demand with revalidatePath or revalidateTag after a mutation or a CMS webhook.

### task
`app/exercises/16-rendering/` has three pages; `static/` is done.

1. `dynamic/page.tsx` uses no request data, so a build would make it static by mistake. Make it dynamic: read the `user-agent` request header and show it in `<p data-testid="ua">`.
2. `isr/page.tsx`: keep it static, but rebuilt at most every **30** seconds.

### hints
1. Which function from next/headers reads the request headers, and what does it return in Next 15 and 16? For ISR, the page needs one exported constant at the top level.
2. Make the dynamic page async, await headers and call get with "user-agent", and render the value in the paragraph. In the ISR page, export a constant named revalidate with the value 30.

## step use-cache
title: Cache Components and "use cache"
kind: code
lang: ts
check: script
minutes: 7

### concept
Next.js 16 adds a second caching model, **Cache Components**, turned on with `cacheComponents: true` in `next.config.ts` (on in new projects). It runs here in the small second app, **cache-lab**, because the flag is for a whole app.

The default flips: **everything is dynamic**, and you choose what to cache with the **`"use cache"`** directive (on a function, a component or a file):

```ts
import { cacheLife, cacheTag } from "next/cache";

export async function getPrices() {
  "use cache";
  cacheLife("hours");          // "minutes", "days", "max" or { stale, revalidate, expire }
  cacheTag("prices");          // a name to invalidate it by
  return db.price.findMany();
}
```

- Invalidate with **`updateTag("prices")`** in a Server Action (expires now: the user reads their own write) or **`revalidateTag("prices", "max")`** (stale-while-revalidate; also in route handlers). In Next 16 `revalidateTag` needs that second argument.
- Request data (`cookies()`, `headers()`, `connection()`, uncached fetches) can't be inside a cached function, and on a page it goes inside `<Suspense>`. The rest becomes a **static shell** sent at once: Partial Prerendering.
- With Cache Components, the old segment configs `dynamic`, `revalidate` and `fetchCache` go away.

### interview
With Cache Components on, everything is dynamic by default and I opt in to caching with "use cache" on a function or component, set the lifetime with cacheLife and label it with cacheTag. After a mutation I call updateTag in a Server Action so the user reads their own write, or revalidateTag with a profile for stale-while-revalidate. Request data stays inside Suspense, so the page is a static shell plus streamed parts.

### task
The cache-lab page shows a "views" number from `getStats()` in `data.ts`; it changes on every reload.

1. `data.ts`: cache `getStats` with `"use cache"`, `cacheLife("minutes")` and `cacheTag("stats")`. Remove the `connection()` call: it waits for a real request, which a cached function can't do.
2. `actions.ts`: in `refreshStats` (the page's "Refresh stats" button), expire the `"stats"` tag at once.

Then two reloads show the same number, and "Refresh stats" gives a new one that stays.

### hints
1. The directive is a string on the first line of the function body. Which invalidation function expires a tag at once, and only works in Server Actions?
2. In data.ts import cacheLife and cacheTag from next/cache, delete the connection line and its import, put the "use cache" directive first in getStats, then call cacheLife with "minutes" and cacheTag with "stats". In actions.ts import updateTag from next/cache and call it with "stats".

## step tags
title: revalidateTag or updateTag?
kind: predict
minutes: 2
answer: 3

### concept
Both expire tagged cache entries. They differ in **when** the fresh data appears and **where** you may call them.

### interview
updateTag is for read-your-own-writes inside a Server Action: the entry expires at once. revalidateTag with a profile marks it stale, serves the old value once and refreshes in the background, and it also works in route handlers such as a CMS webhook.

### task
A CMS sends a webhook to a **route handler** when an article changes. Readers may see the old article for a moment, but the page must stay fast. Which call fits?

### choices
1. `updateTag("articles")`
2. `revalidatePath("/")` on every request
3. `export const dynamic = "force-dynamic"` on the article page
4. `revalidateTag("articles", "max")`

### why
A webhook runs in a route handler, where `updateTag` isn't allowed (it is for Server Actions). `revalidateTag` with a profile marks the entries stale: the next reader gets the old article while a fresh one is made in the background (stale-while-revalidate), so the page stays fast.
