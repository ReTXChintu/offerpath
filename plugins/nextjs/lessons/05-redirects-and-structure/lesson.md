---
id: redirects-and-structure
title: Redirects, route groups and private folders
order: 5
minutes: 13
interviewWeight: 2
topics: [nextjs, redirect, permanentredirect, route groups, private folders]
---

## step redirects
title: redirect() and permanentRedirect()
kind: code
lang: tsx
check: script
minutes: 5

### concept
`redirect(url)` and `permanentRedirect(url)` come from `next/navigation`:

| Call | In a Server Component | In a Server Action |
|---|---|---|
| `redirect()` | **307** (temporary) | **303** (the browser then does a GET) |
| `permanentRedirect()` | **308** (permanent: search engines move the ranking) | 303 |

Both **throw**, so code after them never runs; don't put them inside a `try`/`catch`. 307 and 308 keep the HTTP method, unlike the old 301 and 302.

Other places to redirect: `redirects` in `next.config.ts` (fixed rules, before routing), `NextResponse.redirect` in `proxy.ts` (per request, before rendering) and `router.push` in the browser.

### interview
redirect() gives a 307 in a Server Component and a 303 in a Server Action; permanentRedirect() gives a 308 for URLs that moved for good. Both throw, so they must not be wrapped in try/catch. For fixed rules I prefer next.config redirects, and proxy.ts for rules that depend on the request.

### task
1. `old-page/page.tsx`: this URL moved for good to `/exercises/11-redirects/new-page`. Send every visitor there permanently.
2. `dashboard/page.tsx`: await `searchParams` and read `user`. Without it, send the visitor to `/exercises/11-redirects/login` (temporary). With it, render `<h1>Hello, {user}</h1>`.

### hints
1. One redirect is permanent and one is temporary. Which two functions from next/navigation match those, and what status does each send?
2. In the old page, call permanentRedirect with the new path. In the dashboard, destructure user from the awaited searchParams, call redirect with the login path when it is missing, and return the heading otherwise.

## step route-groups
title: Route groups and private folders
kind: code
lang: tsx
check: script
minutes: 4

### concept
A folder in parentheses, like **`(marketing)`**, is a **route group**: it organizes files but is **not part of the URL**. `app/(marketing)/pricing/page.tsx` is `/pricing`. Each group can have its **own layout** (a public header for `(marketing)`, a sidebar for `(app)`), even its own root layout.

A folder that starts with an underscore, like **`_components`**, is a **private folder**: it and everything in it is never a route. Good for components and helpers that live next to the routes that use them.

```
app/
  (marketing)/layout.tsx       ← marketing header
  (marketing)/about/page.tsx   → /about
  (shop)/cart/page.tsx         → /cart
  _lib/format.ts               ← never a route
```

Two groups must not produce the same URL (that's a build error).

### interview
Route groups in parentheses organize routes and give them different layouts without changing the URL. Private folders with an underscore prefix are ignored by the router, so I keep components next to the routes that use them.

### task
In `app/exercises/12-groups/` there are two groups, `(marketing)` and `(shop)`, each with a layout, and a private folder `_components` with a `PriceCard`.

Fill in `(marketing)/pricing/page.tsx`: render `<h1>Pricing</h1>` and two `PriceCard`s, plan `Free` with price `0` and plan `Pro` with price `12`. Its URL is `/exercises/12-groups/pricing`, and it should show the marketing banner from the group's layout.

### hints
1. The file is already inside the group folder, so the group's layout wraps it. Where is PriceCard, relative to this file?
2. Import PriceCard from the _components folder two levels up, export a default component, and render the heading and the two cards with their plan and price props.

## step redirect-status
title: Which status code?
kind: predict
minutes: 2
answer: 1

### concept
A Server Action runs from a form POST. After it saves, it usually sends the user to another page with `redirect()`.

### interview
Inside a Server Action, redirect() answers 303 See Other, so the browser follows it with a GET and a refresh doesn't post the form again.

### task
A Server Action saves a form and then calls `redirect("/orders")`. What status does the response have?

### choices
1. 307 Temporary Redirect
2. 303 See Other
3. 308 Permanent Redirect
4. 200, with the orders page in the body

### why
In a Server Action, `redirect()` answers **303 See Other**: the browser follows it with a GET, so a reload won't post the form again. In a Server Component the same call gives 307.
