---
id: app-router
title: Routing, layouts and navigation
order: 1
minutes: 22
interviewWeight: 3
topics: [nextjs, next.js, app router, routing, layouts, navigation]
---

## concept
These lessons check a **real Next.js 16 project**. Offerpath runs `next dev` for it on your computer. Each step names its files at the top of the editor, after a line like `// ==== file: app/exercises/01-routing/about/page.tsx ====`. Press **Check** and the files are written into the project, then the checks open your pages. You can also open the project in VS Code.

## step pages
title: Folders are routes
kind: code
lang: tsx
check: script
minutes: 5

### concept
In the App Router, **folders are routes**. The folder `app/blog/` maps to the URL `/blog`, and `app/blog/archive/` to `/blog/archive`.

A folder is a public page only when it has a **`page.tsx`** that `export default`s a React component:

```tsx
// app/contact/page.tsx  →  /contact
export default function ContactPage() {
  return <h1>Contact</h1>;
}
```

Other files in a folder (components, helpers) are never routes. Only `page.tsx` and `route.ts` make a URL public. Special files add UI to a segment: `layout`, `template`, `loading`, `error`, `not-found`. Pages are **Server Components** by default.

### interview
In the App Router the folder structure inside app defines the URLs. A segment becomes public when it has a page file with a default export; special files like layout, loading and error add UI for that segment. Pages are Server Components unless I mark them with "use client".

### task
Make two new pages in the exercise folder `app/exercises/01-routing/`:

- `/exercises/01-routing/about` shows a heading `<h1>About us</h1>`;
- `/exercises/01-routing/about/team` shows `<h1>Our team</h1>`.

Both files are already named in the editor; write their components.

### hints
1. The path in each marker line is already the right one. What must a page file export for Next.js to render it?
2. Each file needs a default export: a function component that returns an h1 with the exact text. The team page lives one folder deeper, so its URL is one segment longer.

## step layout
title: A layout that persists
kind: code
lang: tsx
check: script
minutes: 6

### concept
A **`layout.tsx`** wraps every page in its folder and in the folders below. It receives the page as `children`:

```tsx
import Link from "next/link";

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <nav><Link href="/docs">Docs</Link> <Link href="/docs/faq">FAQ</Link></nav>
      {children}
    </div>
  );
}
```

**Layouts persist.** When you move between two pages that share a layout, the layout is **not** mounted again: its state stays, and only the `children` part changes. Layouts nest (the root layout wraps a section layout, which wraps the page). The root `app/layout.tsx` is required and renders `<html>` and `<body>`.

`<Link>` from `next/link` does a client-side navigation: no full reload, so the layout really stays mounted.

### interview
A layout wraps a route segment and everything below it, and it stays mounted while I navigate between its pages, so its state is kept and it doesn't re-render. Layouts nest, and the root layout is required because it renders html and body.

### task
The section `/exercises/02-layouts` has two pages (Overview and Settings) and a layout that shows neither of them yet. In `layout.tsx`:

1. Render a `<nav data-testid="section-nav">` with two `Link`s: to `/exercises/02-layouts` and to `/exercises/02-layouts/settings`.
2. Under it, render the `Counter` from `./Counter` with `label="Layout counter"`.
3. Then render the page itself.

Open both pages in the browser, click the counter, switch pages: the count stays.

### hints
1. A layout gets the current page as a prop. Where does it appear in your JSX right now?
2. Import Link from next/link and the Counter component from the same folder. Put the nav, then the counter, then the children prop inside the section.

## step template
title: A template remounts
kind: code
lang: tsx
check: script
minutes: 4

### concept
A **`template.tsx`** looks like a layout (it also gets `children`), but it gets a **new key on every navigation**, so React mounts it again: its state resets and its effects run again. Use it for enter animations, a per-page log or a form that must start empty on each page.

The order is: layout → template → page. So a layout's state survives navigation, a template's doesn't.

### interview
A template has the same shape as a layout, but Next.js gives it a new key on each navigation, so it remounts and its state and effects reset. I use a layout for shared UI that should keep state, and a template when something must start fresh on every page, like an enter animation.

### task
The layout from the last step is done. Fill in `template.tsx` in the same folder: wrap the page in `<div data-testid="template">`, with `<Counter label="Template counter" />` above the children.

In the browser, click both counters and switch pages: the layout counter keeps its value, the template counter goes back to 0.

### hints
1. A template is written like a layout: a default export that receives children and returns JSX around them.
2. Import Counter from the same folder. Return a div with the test id "template" that holds the counter with its label and then the children.

## step active-link
title: Link, usePathname and useRouter
kind: code
lang: tsx
check: script
minutes: 6

### concept
`<Link href="/path">` navigates on the client and **prefetches** the page when the link is on screen (in production), so the next page often opens at once.

For navigation in code, and to read the URL, use the hooks from **`next/navigation`** (not the old `next/router` of the Pages Router):

```tsx
"use client";
import { usePathname, useRouter } from "next/navigation";

const pathname = usePathname();   // "/shop/cart"
const router = useRouter();
router.push("/checkout");          // also replace(), back(), refresh()
```

Hooks need a **Client Component**: the file starts with `"use client"`. Then `pathname === href` tells you which link is active.

### interview
For internal links I use next/link, which navigates on the client and prefetches. For navigation in code I use useRouter from next/navigation, and usePathname to style the active link; both need a Client Component. next/router is the old Pages Router API.

### task
`NavLinks.tsx` shows three links (Page A, B, C) for the pages under `/exercises/03-links`.

1. Mark the link of the current page with `aria-current="page"` and `className="active"`. Only that link.
2. Add a button with the text `Go to C` that navigates to `/exercises/03-links/c` with the router.

### hints
1. Reading the current path needs a hook, and hooks only run in one kind of component. What must the first line of the file be?
2. Use usePathname and useRouter from next/navigation. Compare the pathname with each link's href to decide the two attributes, and give the button an onClick that calls the router's push method with the path of page C.
