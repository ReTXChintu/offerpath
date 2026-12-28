---
id: data-and-params
title: Data fetching, dynamic routes and searchParams
order: 3
minutes: 18
interviewWeight: 3
topics: [nextjs, data fetching, dynamic routes, generatestaticparams, searchparams, params]
---

## step parallel-fetch
title: Fetch in a Server Component, in parallel
kind: code
lang: tsx
check: script
minutes: 5

### concept
A Server Component can be an `async` function: you `await` data right inside it. No `useEffect`, no loading state, no API route of your own. Call your data layer (database, ORM, a function) directly.

Two `await`s in a row are a **waterfall**: the second starts only when the first is done. Independent requests should start together:

```tsx
export default async function Page() {
  const [orders, users] = await Promise.all([getOrders(), getUsers()]);
  return <p>{orders.length} orders from {users.length} users</p>;
}
```

For an external API use `fetch`. In Next 15 and 16 (classic model) `fetch` is **not cached** by default; opt in with `{ cache: "force-cache" }` or `{ next: { revalidate: 60 } }`. React's `cache()` de-duplicates the same call within one request.

### interview
I fetch data in async Server Components, close to where it's used, calling the data layer directly instead of my own API routes. Independent requests run in parallel with Promise.all to avoid waterfalls, and slow parts go inside Suspense so the page can stream.

### task
`page.tsx` imports `getJobs` and `getCompanies` from `@/lib/data` (each waits 150 ms, like a database). Make the page load **both at the same time**, then render:

- every job title in `<ul data-testid="jobs">`;
- every company name in `<ul data-testid="companies">`.

### hints
1. The page must be an async component to await anything. How do you start two promises together and wait for both?
2. Await Promise.all with both calls and destructure the two arrays. Map the jobs to li elements with the title and the companies to li elements with the name, each list with its test id and a key.

## step dynamic-segments
title: Dynamic segments and generateStaticParams
kind: code
lang: tsx
check: script
minutes: 6

### concept
A folder name in brackets is a **dynamic segment**: `app/blog/[slug]/page.tsx` matches `/blog/anything`. Since Next 15, **`params` is a Promise**: you must `await` it (Next 16 removed the old synchronous access).

```tsx
export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await getProduct(id);
  return <h1>{product?.name}</h1>;
}
```

A **catch-all** `[...parts]` matches one or more segments (`/docs/a/b` gives `["a", "b"]`); `[[...parts]]` also matches none.

**`generateStaticParams()`** returns the params to **pre-render at build time** (like `getStaticPaths` in the Pages Router). Others render on demand, unless `export const dynamicParams = false` makes them 404.

### interview
Dynamic segments use brackets in the folder name, and since Next 15 params is a Promise, so I await it. generateStaticParams lists the paths to pre-render at build time; unknown ones render on demand unless dynamicParams is false. Catch-all segments give me an array of the remaining path parts.

### task
Two files under `app/exercises/07-dynamic-routes/`:

1. `[slug]/page.tsx`: await `params`, load the post with `getPost(slug)` and render `<h1>{title}</h1>` and `<p>{body}</p>`. No post: `<h1>Post not found</h1>`. Also export `generateStaticParams()` returning every slug from `getPosts()`.
2. `docs/[...parts]/page.tsx`: await `params` and render the parts joined by ` / ` inside `<p data-testid="parts">`.

### hints
1. params arrives as a Promise. What do you need to do before reading slug or parts from it?
2. Destructure slug from the awaited params and pass it to getPost. generateStaticParams is an exported async function that maps every post to an object with a slug key. For the catch-all, join the parts array with a space, a slash and a space.

## step search-params
title: searchParams and filters in the URL
kind: code
lang: tsx
check: script
minutes: 5

### concept
A page receives the query string as **`searchParams`**: `/jobs?q=react&page=2`. Like `params`, it is a **Promise** in Next 15 and 16.

A value can be a `string`, a `string[]` (when repeated: `?tag=a&tag=b`) or `undefined`, so check its type:

```tsx
export default async function Page({ searchParams }: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { sort } = await searchParams;
  const order = typeof sort === "string" ? sort : "newest";
}
```

Reading `searchParams` makes the page **dynamic** (rendered per request). Layouts don't receive it. Keeping filters in the URL makes them shareable, the back button works and the server can render them. A plain `<form method="get">` updates the query string with no JavaScript; in a Client Component use `useSearchParams()` and `router.replace`.

### interview
searchParams is a Promise prop on pages only, and reading it makes the route dynamic. I keep filters and pagination in the URL so they're shareable and server-rendered, and handle a value being a string, an array or missing.

### task
`page.tsx` lists every job. Accept and await `searchParams`, read `q`, and when it is a string keep only the jobs whose **title or tags** contain it, ignoring case. Without `q`, show every job. Render the titles in the existing `<ul data-testid="results">`.

`?q=react` shows React Developer and Full Stack Developer (tag react); `?q=Go` shows only Go Developer.

### hints
1. Read q from the awaited searchParams and check that it is a string. What should both sides of the comparison be turned into so case doesn't matter?
2. Lower-case and trim the query. If it is empty, use every job; otherwise filter the jobs where the lower-cased title includes it or some tag includes it, and map the result into the list.
