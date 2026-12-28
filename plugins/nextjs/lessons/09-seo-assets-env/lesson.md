---
id: seo-assets-env
title: Metadata, images, fonts and environment variables
order: 9
minutes: 16
interviewWeight: 2
topics: [nextjs, seo, metadata, next/image, next/font, environment variables, server-only]
---

## step metadata
title: The Metadata API
kind: code
lang: tsx
check: script
minutes: 5

### concept
Export a **`metadata`** object from a `page.tsx` or `layout.tsx` (Server Components only) to set the `<title>`, the description, Open Graph, robots and more. For data-based metadata, export **`async function generateMetadata({ params })`**; `params` is a Promise here too.

```tsx
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Shop", description: "Everything we sell" };

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const product = await getProduct(id);
  return { title: product?.name ?? "Not found" };
}
```

- A layout's `title.template` (`"%s | My Shop"`) adds a suffix to child titles. This project's root layout uses `"%s | Next Playground"`.
- One file exports either `metadata` or `generateMetadata`, not both.
- Other SEO files: `app/sitemap.ts`, `app/robots.ts`, `opengraph-image.tsx`, `icon.png`.

### interview
I use the Metadata API: a static metadata export for fixed pages and generateMetadata for dynamic ones, with a title template in the root layout. Next renders it into the head on the server, which is a big SEO plus over a client-only SPA, and I add sitemap.ts, robots.ts and Open Graph images.

### task
1. `app/exercises/20-metadata/page.tsx`: the title `Metadata Lesson` and the description `Learn the Next.js Metadata API`.
2. `[slug]/page.tsx`: `generateMetadata` that awaits `params`, loads the post with `getPost(slug)` and returns its title as `title` and its body as `description`; without a post, the title `Post not found`.

The page titles become `Metadata Lesson | Next Playground` and `Hello Next.js | Next Playground`.

### hints
1. A fixed page exports a constant; a page whose title depends on data exports an async function. What type do both use?
2. Import the Metadata type from next. In the list page, export a metadata constant with the two fields. In the post page, export generateMetadata: await params, call getPost, return an object with the title only when there is no post, or with title and description from the post.

## step image-font
title: next/image and next/font
kind: code
lang: tsx
check: script
minutes: 5

### concept
**`<Image>`** from `next/image` resizes for each screen (`srcset`), serves modern formats, **lazy loads** by default and **prevents layout shift**, because it knows the size (from `width`/`height`, or from a **static import**):

```tsx
import Image from "next/image";
import logo from "./logo.png";             // the import knows width and height

<Image src={logo} alt="Acme logo" preload />
```

For the main picture of the page (the LCP element), use **`preload`** (Next 16's name for the old `priority`). Remote images need `images.remotePatterns` in `next.config.ts`.

**`next/font`** self-hosts fonts at build time: no request to Google at runtime, no layout shift (it sizes a fallback font to match), and the font is preloaded. Call it once at **module level**:

```tsx
import localFont from "next/font/local";
const brand = localFont({ src: "./fonts/Brand.woff2" });
<main className={brand.className}>…</main>
```

`next/font/google` does the same for Google Fonts. (This project uses `next/font/local` with the Geist font that ships inside Next.js, so it works offline.)

### interview
next/image gives responsive srcsets, modern formats, lazy loading and no layout shift because the size is known; for the LCP image I use preload. next/font self-hosts fonts at build time, so there's no runtime request to Google and no layout shift from swapping fonts.

### task
In `app/exercises/21-image-font/page.tsx` (the folder has `hero.png` and `fonts/Geist-Regular.woff2`):

1. Replace the plain `<img>` with `Image` from `next/image`, using a **static import** of `./hero.png`, `alt="Mountains at sunset"` and `preload`.
2. Load `./fonts/Geist-Regular.woff2` with `next/font/local` at the top level of the file, and put its `className` on the wrapper `<div>`.

### hints
1. A static import of the picture gives Next its size. Where must the font loader be called: inside the component or outside it?
2. Import Image from next/image and the picture from ./hero.png, and render Image with the imported picture as src, the alt text and the preload prop. Import localFont from next/font/local, call it above the component with an object whose src is the font path, and use its className on the div.

## step env
title: Environment variables and server-only
kind: code
lang: tsx
check: script
minutes: 5

### concept
Next.js loads `.env`, `.env.local`, `.env.development` and `.env.production` by itself.

- Variables are **server-only by default**: `process.env.STRIPE_KEY` works in Server Components, actions and route handlers, and is `undefined` in the browser.
- Variables starting with **`NEXT_PUBLIC_`** are **inlined into the browser bundle at build time**. Never put secrets there.
- `import "server-only"` at the top of a module makes the **build fail** if a Client Component ever imports it, which protects secrets and database code. (`client-only` is the opposite.)
- Client Components also render on the server, so never read a secret inside one.

This project's `.env.development` holds demo values: `NEXT_PUBLIC_APP_NAME=Next Playground` and `SECRET_API_KEY=demo-key-not-real`.

### interview
Environment variables are server-only unless they start with NEXT_PUBLIC_, which inlines them into the client bundle at build time, so secrets never get that prefix. I keep secret-using code in modules that import server-only, so an accidental import from a Client Component fails the build.

### task
In `app/exercises/22-env/`:

1. `secret.ts`: make sure a Client Component can never import it.
2. `AppName.tsx` (a Client Component): show `NEXT_PUBLIC_APP_NAME` inside the `<strong data-testid="app-name">`.
3. `page.tsx`: show `Key loaded: yes` or `Key loaded: no` in `<p data-testid="key-status">`, from `hasSecretKey()` in `./secret`. **Never** render the key itself.

### hints
1. One line at the very top of secret.ts protects it. Which variable can a Client Component read, and why that one?
2. Add the server-only import as the first line of secret.ts. In AppName, render process.env with the public variable's name. In the page, import hasSecretKey and render yes or no from its result inside the paragraph.
