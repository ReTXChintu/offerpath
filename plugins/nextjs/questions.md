# Next.js interview questions

Short model answers for Next.js 16 and the App Router. Say them in your own words.

### 1. What is the difference between the App Router and the Pages Router?
The App Router (`app/`) is built on React Server Components: nested layouts that persist, special files per segment (layout, loading, error, not-found), streaming, Server Actions and async data fetching inside components. The Pages Router (`pages/`) uses getServerSideProps and getStaticProps, and every page is a client component. New projects use the App Router; both can live in one app during a migration.

### 2. What are React Server Components, and why use them?
Components that run only on the server. They can be async, read the database and secrets directly, and send no JavaScript to the browser, only the rendered result. That means smaller bundles, no client-side data waterfalls and secrets that stay on the server. Interactivity lives in Client Components marked with "use client".

### 3. What does "use client" do? Is a Client Component rendered only in the browser?
It marks a boundary: that module and everything it imports go into the client bundle. Client Components are still rendered to HTML on the server first, then hydrated in the browser, where they can use state, effects, events and browser APIs. I keep the boundary as low as possible, on small leaf components.

### 4. How do you use a Server Component inside a Client Component?
You can't import it, because an import from a client file becomes client code. But a Server Component parent can pass it as children (or another ReactNode prop) into the Client Component: the server renders it and the client wrapper only places it. Props that cross the boundary must be serializable.

### 5. How do you fetch data in the App Router?
In an async Server Component with await, calling the data layer directly instead of my own API routes. Independent requests run in parallel with Promise.all, slow parts go inside Suspense so the page streams, and React's cache() de-duplicates a call within one request. For client-only needs like polling or live search, I use SWR or React Query, or pass a promise to the client and read it with use().

### 6. What changed with params, searchParams, cookies() and headers() in Next 15 and 16?
They're asynchronous: params and searchParams are Promises, and cookies() and headers() return Promises, so I await them. Next 15 still allowed synchronous access with a warning; Next 16 removed it. Reading any of them makes the route dynamic.

### 7. Explain SSG, SSR and ISR in the App Router.
SSG renders at build time, the default when a route uses no request data; generateStaticParams lists the dynamic paths to pre-render. SSR, or dynamic rendering, happens per request and is triggered by cookies(), headers(), searchParams, connection() or uncached fetches. ISR keeps a page static but regenerates it in the background after the revalidate time, with stale-while-revalidate, or on demand with revalidatePath or revalidateTag.

### 8. What are Cache Components and "use cache" in Next 16?
An opt-in model, cacheComponents true in next.config, where everything is dynamic by default and I cache explicitly with the "use cache" directive on a function, component or file, with cacheLife for the lifetime and cacheTag for invalidation. Request data goes inside Suspense, so pages get a static shell plus streamed dynamic parts: Partial Prerendering. It replaces route segment configs like revalidate and dynamic.

### 9. revalidatePath, revalidateTag or updateTag?
revalidatePath invalidates what is cached for one route path. revalidateTag(tag, profile) marks tagged data stale with stale-while-revalidate (Next 16 needs the profile argument) and works in Server Actions and route handlers, so it suits a CMS webhook. updateTag(tag) works only in Server Actions and expires the entry at once, so the user reads their own write.

### 10. What are Server Actions? Are they secure?
Async functions marked "use server" that the client can call, usually through a form's action. They receive FormData, work without JavaScript (progressive enhancement), and can revalidate and redirect. Each one is a public POST endpoint, so I validate the input (with zod, say) and check authentication and authorization inside every action.

### 11. How do you show validation errors from a Server Action?
With useActionState in a Client Component. The action receives the previous state and the FormData and returns the new state, for example an error message, which the component renders. The hook also gives a pending flag for the submit button. Expected errors are returned, not thrown, and the form still works before JavaScript loads.

### 12. When would you use a route handler instead of a Server Action?
For endpoints other clients call: webhooks, a mobile app, third parties, file downloads or public GET APIs. A route handler is a route.ts that exports a function per HTTP method with the web Request and Response. For mutations from my own UI, Server Actions are simpler.

### 13. What is proxy.ts (middleware) in Next 16?
middleware.ts was renamed to proxy.ts, with a function named proxy. It runs before routing, on the Node.js runtime, for redirects, rewrites, headers and optimistic auth checks, limited by config.matcher. It must stay fast, and it isn't the only security layer: the data layer checks again.

### 14. How do you protect pages and data?
The session lives in an httpOnly, secure, sameSite cookie, signed or encrypted. The proxy does an optimistic check, the page or layout redirects when there is no session, and a data access layer does the real authorization before every read or mutation, including inside Server Actions. A check only in a layout isn't enough, since layouts don't re-render on every navigation.

### 15. How do loading.tsx and Suspense work together?
loading.tsx wraps the segment's page in a Suspense boundary, so its fallback shows at once while the page streams in. Extra Suspense boundaries inside the page stream independent parts in parallel, all in one HTTP response. The status code and headers are sent before streaming starts, so notFound and redirect should run before the first boundary when possible.

### 16. How does error handling work in the App Router?
error.tsx is a client error boundary per segment; it gets the error and retry(). It doesn't catch errors in the same segment's layout, so the parent's error.tsx or global-error.tsx does. notFound() returns a real 404 and renders the nearest not-found.tsx. In production, server error messages are hidden and a digest links to the server log.

### 17. What is the difference between a layout and a template?
A layout wraps its segment and stays mounted during navigation, so its state is kept and it doesn't re-render. A template has the same shape, but Next gives it a new key on each navigation, so it remounts and its state and effects reset. I use a template for enter animations or anything that must start fresh per page.

### 18. What causes hydration errors, and how do you fix them?
The first client render differs from the server HTML: dates, Math.random, window or localStorage checks, locale formatting, invalid HTML nesting or browser extensions. I move browser-only values into useEffect, pass server-computed values as props, use suppressHydrationWarning for a tiny known difference, or load a browser-only widget with next/dynamic and ssr false.

### 19. Why use next/image and next/font?
next/image gives responsive srcsets, modern formats, lazy loading and no layout shift because the size is known; I use preload for the LCP image. next/font self-hosts fonts at build time, so there is no runtime request to Google, the font is preloaded and a size-adjusted fallback avoids layout shift.

### 20. How are environment variables handled?
They are server-only by default. Variables starting with NEXT_PUBLIC_ are inlined into the client bundle at build time, so secrets never get that prefix, and changing one needs a rebuild. I protect server modules with import "server-only", so an import from a Client Component fails the build.

### 21. What are parallel and intercepting routes?
Parallel routes are @slot folders that a layout receives as props and renders side by side; each slot needs a default.tsx in Next 16. Intercepting routes like (.)photo show different UI for a navigation inside the app. Together they build modals with their own URL that show the full page on a reload.

### 22. How would you improve the performance of a Next.js app?
Keep components on the server and push "use client" down, lazy load heavy widgets with next/dynamic, stream with Suspense, cache with ISR or "use cache", use next/image and next/font, and avoid data waterfalls. I measure with the build output, the bundle analyzer and Web Vitals. The React Compiler, stable in Next 16, removes most manual memoization.

### 23. How do you deploy Next.js outside Vercel?
next build and next start behind a reverse proxy, or output standalone in a Docker image that runs node server.js. With several instances I configure a shared cache handler so ISR and tags stay in sync. output export gives a static site without server features: no SSR, Server Actions, ISR or proxy.

### 24. When would you choose a plain React SPA over Next.js?
When the app sits behind a login so SEO doesn't matter, it's very interactive like a dashboard or an editor, there is already a separate backend such as a NestJS API, and static hosting without a Node server is enough. Next.js wins when SEO and first-load speed matter or I want server code next to the UI.
