---
id: advanced
title: Hydration, modals, performance and deployment
order: 10
minutes: 20
interviewWeight: 2
topics: [nextjs, hydration, parallel routes, intercepting routes, next/dynamic, performance, deployment, docker]
---

## step hydration
title: Fix a hydration error
kind: code
lang: tsx
check: script
minutes: 5

### concept
**Hydration**: React in the browser attaches to the HTML from the server. It renders once more and expects the **same output**. If the first browser render differs, you get a **hydration error**.

Usual causes: `new Date()` or `Date.now()`, `Math.random()`, `typeof window !== "undefined"` branches, `localStorage`, time zone or locale formatting, invalid HTML nesting (`<div>` inside `<p>`), browser extensions that change the page.

Fixes:

- render the browser-only value **after mount**, in `useEffect`;
- compute it on the server and pass it down as a prop;
- `suppressHydrationWarning` only for a small, known difference such as a timestamp;
- `dynamic(() => import(…), { ssr: false })` for a widget that only works in the browser.

```tsx
"use client";
const [width, setWidth] = useState<number | null>(null);    // the same on server and first render
useEffect(() => setWidth(window.innerWidth), []);           // browser only
return <span>{width ?? "…"}</span>;
```

### interview
A hydration error means the first client render doesn't match the server HTML, usually because of dates, random values, window checks or invalid nesting. I move browser-only values into useEffect, pass server-computed values as props, or use suppressHydrationWarning for a tiny known difference.

### task
`Widgets.tsx` has two components that break hydration: `Clock` renders the current time and `Lucky` a random number.

- `Clock`: start with `null`, set the time (`toLocaleTimeString("en-GB")`) in an effect, show `--:--:--` until then.
- `Lucky`: the same idea for `Math.floor(Math.random() * 100)`; show `?` until then.

The server HTML must contain only the placeholders.

### hints
1. The server and the browser's first render must produce the same text. Which hook runs only in the browser, after the first render?
2. In each component, keep the value in useState starting at null, set it inside a useEffect with an empty dependency list, and render the value or the placeholder when it is still null.

## step modal
title: Parallel and intercepting routes: a modal
kind: code
lang: tsx
check: script
minutes: 6

### concept
**Parallel routes**: a folder named **`@slot`** (like `@modal`) is a slot. The parent layout receives it as a prop next to `children` and renders both. Slots aren't in the URL. In Next 16 **every slot needs a `default.tsx`** (what to show when nothing matches; usually `null`).

**Intercepting routes**: a folder like **`(.)photo`** means "when the user navigates **inside the app** to `photo/…` at this level, show this instead". `(..)` is one level up, `(...)` the app root.

Together they make the classic modal:

```
app/feed/
  layout.tsx                      // ({ children, modal }) => <>{children}{modal}</>
  post/[id]/page.tsx              // the full page: a direct visit or a reload
  @modal/default.tsx              // return null
  @modal/(.)post/[id]/page.tsx    // the modal: a click inside the app
```

Click a link: the modal opens over the list and the URL changes (shareable). Reload: the full page.

### interview
Parallel routes are @slot folders that a layout renders side by side, and intercepting routes like (.)photo catch a client-side navigation and show different UI. Together a link opens a modal with its own URL, and a reload shows the full page. In Next 16 each slot needs a default.tsx.

### task
In `app/exercises/24-modal/` (a gallery with `photo/[id]/page.tsx`, `@modal/default.tsx` and a `Modal` component):

1. `layout.tsx`: accept the `modal` prop and render it after `children`.
2. `@modal/(.)photo/[id]/page.tsx`: await `params` and render `<Modal>` (from `../../../Modal`) with `Photo {id} (modal)` in an `<h2>`.

In the browser, click a photo: a modal. Reload: the full page.

### hints
1. The slot's folder name, without the @, is the name of the layout's new prop. What does the intercepting page wrap its content in?
2. Add modal to the layout's props type and render it after the children. In the intercepting page, make the component async, read id from the awaited params, and return Modal around the heading with the id.

## step lazy-load
title: Lazy load a heavy widget
kind: code
lang: tsx
check: script
minutes: 4

### concept
The best way to send less JavaScript: **keep code on the server** and push `"use client"` down to small leaves.

For a heavy client widget (charts, editors, maps), **lazy load** it with `next/dynamic`: it goes into its own chunk and loads later.

```tsx
"use client";
import dynamic from "next/dynamic";

const Map = dynamic(() => import("./Map"), {
  ssr: false,                                  // browser only (allowed in Client Components)
  loading: () => <p>Loading map...</p>,
});
```

You can also `await import("lib")` inside an event handler, so a library loads only on click. The **React Compiler** (stable in Next 16, `reactCompiler: true`) memoizes for you, so less `useMemo`/`useCallback`. Measure with the `next build` output, the bundle analyzer and Web Vitals (LCP, INP, CLS).

### interview
I cut client JavaScript by keeping components on the server and pushing the client boundary down, lazy load heavy widgets with next/dynamic, use next/image and next/font, and measure with the build output and Web Vitals. In Next 16 the React Compiler removes most manual memoization.

### task
`ChartLoader.tsx` imports `HeavyChart` statically, so it is always in the page's bundle. Load it with `next/dynamic` instead: browser only, with `<p>Loading chart...</p>` while it loads. Remove the static import.

### hints
1. The function from next/dynamic takes a function that imports the module, and an options object. Which option skips server rendering?
2. Delete the static import, import dynamic from next/dynamic, and create HeavyChart by calling it with an arrow function that imports ./HeavyChart and an options object with ssr set to false and a loading function that returns the paragraph.

## step deploy
title: Deployment, and Next.js or a React SPA?
kind: read
minutes: 4

### concept
**Vercel**: push to Git and it builds and deploys; ISR, image optimization, caching and preview URLs work with no setup. Easiest, but you pay per use and depend on one vendor.

**Self-hosting with Node**: `next build` then `next start`. Everything works (ISR, Server Actions, images). Put a reverse proxy (Nginx, Traefik) in front. With several instances, share the cache (a custom `cacheHandler`, e.g. Redis) so ISR and tags stay in sync.

**Docker**: `output: "standalone"` in `next.config.ts` makes `.next/standalone` with a small `server.js` and only the `node_modules` it needs. Copy `public/` and `.next/static/` next to it and run `node server.js`. Small images, good for Kubernetes or ECS.

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build                 # next.config.ts: output: "standalone"

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
CMD ["node", "server.js"]
```

**Static export**: `output: "export"` writes plain HTML files (no server): no SSR, no Server Actions, no ISR, no proxy. Fine for simple sites on a CDN.

**Next.js or a Vite SPA?**

- **Next.js** when SEO and a fast first load matter (SSR, SSG, streaming), you want server code next to the UI (Server Components, Server Actions, route handlers), and image and font optimization: marketing sites, shops, content sites, SaaS with public pages.
- **A Vite SPA** when the app is behind a login (no SEO), very interactive (dashboards, editors), you already have a separate backend (a NestJS API), and you want static hosting with no Node server. Fewer concepts and no server/client boundary.

### interview
On Vercel everything works out of the box. Self-hosted, I build with output standalone into a Docker image and run node server.js behind a reverse proxy, with a shared cache handler when there are several instances. I pick Next.js when SEO and first-load speed matter or I want server code next to the UI; for an internal dashboard behind a login with a separate API, a Vite SPA is simpler.
