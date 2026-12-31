---
id: structure
title: Document structure and semantic elements
order: 1
minutes: 16
interviewWeight: 3
topics: [html, semantic html, accessibility, landmarks, headings]
---

## concept
You write JSX every day, so the HTML you ship is mostly whatever your components return. Interviewers ask about plain HTML because it decides three things your React code cannot fix later: what a screen reader announces, what a search engine understands, and what works before JavaScript loads.

In these lessons the **preview** beside the editor is your real page in the browser engine, and the checks read that rendered page: its landmarks, its heading outline, the names of its controls.

## step skeleton
title: The document skeleton
kind: code
lang: html
check: script
minutes: 5

### concept
Every page starts with the same few lines, and each one does a job:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Pricing – Acme</title>
  </head>
  <body>…</body>
</html>
```

- **`<!doctype html>`** switches the browser to standards mode. Without it you get "quirks mode", where the box model and other rules behave as they did in old browsers.
- **`lang`** tells screen readers which voice and pronunciation to use, and helps translation tools and search engines.
- **`<meta charset="utf-8">`** must be within the first 1024 bytes, so put it first in the head. Without it, text such as "–" or "₹" can show as broken characters.
- **The viewport meta** makes a phone use its real width. Without it a phone pretends to be about 980 px wide and shows your page zoomed out, and your media queries never match.
- **`<title>`** is the tab's name, the bookmark's name, the search result's headline, and the first thing a screen reader says.

Never add `user-scalable=no` or `maximum-scale=1` to the viewport: it stops people from zooming, which fails WCAG.

### interview
The doctype puts the browser in standards mode. The lang attribute lets screen readers pronounce the page correctly. The charset goes first in the head so text decodes correctly, and the viewport meta makes phones use their real width so responsive CSS works. The title names the page for tabs, search results and screen readers.

### task
This page has no doctype, no language, no charset, no viewport and a useless title. Fix its skeleton:

- start with the HTML doctype;
- say the page is in English;
- make the charset (UTF-8) the first thing in the head;
- add the viewport meta, and let people zoom;
- write a real title of at least 10 characters that says whose page this is.

### hints
1. The doctype is one line before the html element. The language is an attribute on the html element.
2. The head needs two meta elements: one with only a charset attribute, one named viewport whose content sets the width to the device width and the initial scale to 1.
3. The title is still "Untitled". A good title names the page and the site, for example the person and what they do.

## step landmarks
title: Landmarks instead of div soup
kind: code
lang: html
check: script
minutes: 6

### concept
A screen reader user does not read a page top to bottom. They jump: "go to main", "next navigation", "list the landmarks". Those jumps only exist when the page uses **landmark elements**:

| Element | Landmark role | Use it for |
|---|---|---|
| `<header>` (top level) | banner | the site's logo, name, main navigation |
| `<nav>` | navigation | a block of navigation links |
| `<main>` | main | the page's own content, **once per page** |
| `<aside>` | complementary | content beside the main content |
| `<footer>` (top level) | contentinfo | copyright, contact, legal links |
| `<section>` with a name | region | a part of the page worth jumping to |

A `<div>` has no role at all. Ten nested divs with good class names look fine and say nothing.

Two details interviewers like:

- A `<header>` or `<footer>` **inside** an `<article>`, `<section>`, `<main>`, `<aside>` or `<nav>` is not a landmark. It is just the header of that part.
- `<article>` is for content that makes sense on its own: a job posting, a blog post, a comment, a product card.

### interview
I use landmark elements, header, nav, main, aside and footer, so assistive technology can jump between the parts of the page. There is exactly one main. A div has no meaning, so I use it only for styling hooks. An article is for self-contained content such as a post or a card.

### task
This job board is built from divs only: it has no landmarks. Replace the divs with the right elements, keeping the content:

- the top bar becomes the page's banner, and its links a navigation;
- the middle part becomes the one main content area;
- each job becomes a self-contained article;
- the "Tips" box sits beside the main content;
- the bottom bar becomes the page's footer.

### hints
1. Read the class names: header, nav, main, job, sidebar, footer. Almost every one has an element with the same or a similar name.
2. The sidebar is content beside the main content: that is the aside element. Each job is content that stands on its own: an article.
3. Keep the header and the footer directly in the body. Inside the main element they would stop being landmarks.

## step headings
title: One h1, and no skipped levels
kind: code
lang: html
check: script
minutes: 5

### concept
Headings are the page's table of contents. Screen reader users list them and jump by level ("next h2"), and search engines read them to understand the page.

The rules are simple:

- **One `<h1>`** that says what the page is about.
- **Don't skip levels going down**: after an `h2` comes an `h3`, not an `h5`. Going back up any number of levels is fine.
- **Pick the level by structure, never by size.** If an `h2` looks too big, that is a CSS problem.
- **A heading is not a style.** A bold line in a div is not a heading, and a tagline under a name is not a second `h1`.

```html
<h1>Asha Verma</h1>
  <h2>Experience</h2>
    <h3>Acme Labs</h3>
    <h3>Northwind</h3>
  <h2>Skills</h2>
```

### interview
Headings form an outline. I use one h1 for the page's topic and nest h2 to h6 without skipping levels, because screen reader users navigate by headings. I choose the level by structure and change the size with CSS.

### task
This profile page picked its headings by how they look. Fix the outline so it reads:

- level 1: Asha Verma (the only `h1`);
- level 2: Experience, with the two companies at level 3 under it;
- level 2: Skills.

"Full-stack developer" is a tagline, not a heading: make it a paragraph. "Skills" is a bold div: make it a real heading.

### hints
1. Write the outline you want on paper first: which lines are section titles, and which section is inside which?
2. The page has two level 1 headings. Only the name is the page's topic; the tagline is plain text.
3. Experience and Skills are sections of the page, one level under the name. The companies are inside Experience, one level deeper.
