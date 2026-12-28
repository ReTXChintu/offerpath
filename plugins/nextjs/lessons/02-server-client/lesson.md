---
id: server-client
title: Server and Client Components
order: 2
minutes: 16
interviewWeight: 3
topics: [nextjs, react server components, rsc, use client, hydration]
---

## step like-button
title: Server data, client state
kind: code
lang: tsx
check: script
minutes: 6

### concept
In the App Router every component is a **Server Component** by default. It runs only on the server, its JavaScript is never sent to the browser, and it can be `async`: it may read files, query a database and use secrets.

Server Components **cannot** use state, effects, event handlers (`onClick`) or browser APIs. For that, put `"use client"` at the top of a file: it becomes a **Client Component**. It is still rendered to HTML on the server, then it **hydrates** in the browser and becomes interactive.

Data goes from server to client through **props**, which must be serializable (strings, numbers, plain objects, arrays, dates; not functions):

```tsx
// page.tsx: a Server Component
export default async function Page() {
  const user = await db.user.find(1);            // server only
  return <FollowButton initialCount={user.followers} />;
}
```

### interview
Server Components run only on the server, can be async and fetch data directly, and ship no JavaScript. Client Components, marked with "use client", are pre-rendered on the server and then hydrated so they can use state, effects and events. I keep the client boundary low and pass serializable props from server to client.

### task
Two files:

1. `LikeButton.tsx`: a Client Component that takes a prop `initialLikes: number`, keeps the count in state, and adds 1 on each click. The button text is `Likes: N`.
2. `page.tsx` stays a Server Component: read `data/likes.json` (in the project folder) with `readFile`, parse it, and pass its `likes` value to `<LikeButton initialLikes={...} />`.

The page should show `Likes: 7`.

### hints
1. Which of the two files needs state and a click handler, and what must its first line be? The other file must not get that line: it reads a file from disk.
2. In the page, make the component async, await readFile with the path and "utf8", parse the text with JSON.parse and pass the likes number as the prop. In the button, start useState with the prop and add one in onClick.

## step children-pattern
title: The children pattern
kind: code
lang: tsx
check: script
minutes: 5

### concept
A Client Component **cannot import** a Server Component: everything a client file imports becomes client code.

But it **can receive** one as `children` (or any `ReactNode` prop). The server renders that part first, and the client wrapper only places it:

```tsx
// page.tsx (server)
<Tabs>
  <ServerSideReport />    {/* still rendered on the server */}
</Tabs>
```

This is how interactive wrappers (modals, tabs, accordions, context providers) keep server content inside them. A theme provider in the root layout works the same way: the pages under it stay Server Components.

### interview
A Client Component can't import a Server Component, but it can render one passed in as children. The server renders the content first and the client wrapper only owns the interactivity, so I can put a provider or a modal around server-rendered pages without turning them into client code.

### task
`page.tsx` (don't change it) passes the Server Component `<ServerFacts />` as children to `<Collapsible title="…">`. Fix `Collapsible.tsx`:

- a Client Component with props `title` and `children`;
- `open` in state, `true` at first;
- a `<button>` with the title that toggles `open`;
- while open, the children inside `<div data-testid="collapsible-body">`.

### hints
1. The component needs state, so it must be a Client Component. Where do the server-rendered facts arrive in its props?
2. Keep open in useState starting at true, toggle it in the button's onClick, and render the children inside the div with the test id only when open is true.

## step boundary
title: Where does it run?
kind: predict
minutes: 3
answer: 1

### concept
Quick rules for the server/client boundary:

| Need | Where |
|---|---|
| read a file, query the database, use a secret | Server Component |
| `useState`, `useEffect`, `onClick`, `window` | Client Component |
| pass a Server Component into a Client Component | as `children` or another prop |
| pass a function from server to client | not allowed (except a Server Action) |

### interview
"use client" marks a boundary: that file and everything it imports go into the browser bundle. Client Components still render on the server first; "client" means "also runs in the browser", not "only".

### task
`Menu.tsx` starts with `"use client"` and has `import Prices from "./Prices"`. `Prices.tsx` has no directive and reads a price file with `readFile`. What happens?

### choices
1. It works: Prices stays a Server Component because it has no "use client".
2. It fails: Prices becomes client code because a Client Component imports it, and readFile can't run in the browser.
3. It works, but Prices renders twice: once on the server, once in the browser.
4. Next.js turns Menu back into a Server Component automatically.

### why
Everything a "use client" file imports joins the client module graph, so Prices is now client code and its `readFile` (a Node API) can't be bundled for the browser. The fix is the children pattern: render `<Menu><Prices /></Menu>` from a Server Component.
