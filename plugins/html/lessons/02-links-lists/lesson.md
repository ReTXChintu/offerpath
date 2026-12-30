---
id: links-lists
title: Links and lists
order: 2
minutes: 11
interviewWeight: 2
topics: [html, links, lists, accessibility, navigation]
---

## step links
title: Links that say where they go
kind: code
lang: html
check: script
minutes: 6

### concept
A link is an `<a>` **with an `href`**. Without `href` it is not a link at all: the Tab key skips it, Enter does nothing, and a screen reader does not announce it as a link.

Screen reader users often pull up a **list of all links** on a page. In that list "Click here", "Read more" and "here" tell them nothing. The link's text is its **accessible name**, so it must make sense on its own:

```html
<!-- weak -->
To see the salary guide, <a href="/guide">click here</a>.

<!-- good -->
Read the <a href="/guide">2026 salary guide</a>.
```

Links that open a new tab need two things:

```html
<a href="https://example.com/report.pdf" target="_blank" rel="noopener noreferrer">
  Annual report (PDF, opens in a new tab)
</a>
```

- `rel="noopener"` stops the new page from reaching your page through `window.opener`. Modern browsers add it for `target="_blank"` by themselves, but interviewers still expect you to know why it exists. `noreferrer` also hides where the visitor came from.
- Say that it opens a new tab, so nobody is surprised when the Back button stops working.

A link **goes somewhere**. A button **does something**. A "link" that only runs JavaScript should be a `<button>`.

### interview
A link needs an href, otherwise it is not focusable and not announced as a link. Its text is its accessible name, so I write text that makes sense out of context instead of "click here". For target blank I add rel noopener so the new page cannot reach window.opener, and I tell the user it opens a new tab.

### task
Fix the links on this page:

- "Jobs" is an `<a>` without an address: point it at `/jobs`;
- the two "click here" and "Read more" links need text that says where they go (the salary guide, and the interview tips);
- the link to the report opens a new tab: protect it with `rel`, and say in its text that it opens a new tab;
- every link must have its own, different text.

### hints
1. Press Tab in the preview. Which link does the Tab key skip, and what is it missing?
2. Move the meaningful words into the link itself: the name of the guide, the name of the tips page.
3. The rel attribute takes a list of words separated by spaces. The word you need starts with "no" and ends with "opener".

## step lists
title: Lists are lists
kind: code
lang: html
check: script
minutes: 5

### concept
When items belong together, mark them up as a list. A screen reader then says "list, 4 items" and lets the user skip the whole list or step through it. Text with `<br>` and bullets typed by hand is one long paragraph.

| Element | When |
|---|---|
| `<ul>` | the order does not matter: navigation links, features, tags |
| `<ol>` | the order matters: steps, rankings |
| `<dl>` with `<dt>` and `<dd>` | names with values: a glossary, the details of a job |

Rules that trip people up:

- The only children allowed in `<ul>` and `<ol>` are `<li>`. A `<div>` or an `<a>` directly inside is invalid.
- A site menu is a `<nav>` holding a `<ul>` of links. The `<nav>` says "this is navigation", the list says how many links there are.
- `<ol>` has `start`, `reversed` and `type`. Never type "1." yourself.

```html
<dl>
  <dt>Location</dt> <dd>Remote</dd>
  <dt>Salary</dt>   <dd>₹18–24 LPA</dd>
</dl>
```

### interview
I use ul when the order does not matter, ol when it does, and dl for name and value pairs. Real lists let screen readers announce how many items there are and skip them. Only li elements are allowed directly inside ul and ol, and a navigation menu is a nav containing a list of links.

### task
This page fakes three lists with `<br>`, typed numbers and divs. Make them real:

- the three navigation links: an unordered list inside the `<nav>`, one link per item;
- "How to apply": an ordered list of the three steps, without the typed "1.", "2.", "3.";
- "Job details": a description list with three terms (Location, Salary, Type) and their three values.

### hints
1. Each of the three blocks becomes a different kind of list. Which one has an order that matters?
2. In the navigation, every link goes inside its own list item. Nothing but list items may sit directly inside the list.
3. For the job details, the label is a term and the value is its description. Drop the colons and the line breaks.
