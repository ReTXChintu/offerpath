---
id: responsive
title: Responsive design: media and container queries
order: 8
minutes: 18
interviewWeight: 3
topics: [css, responsive design, media queries, container queries, mobile first]
---

## concept
Use the **Phone, Tablet and Desktop** switch above the preview in this lesson. The frame really has that width, so your media queries answer to it. The checks do the same at 375, 768 and 1280 px.

## step mobile-first
title: Mobile first
kind: code
lang: css
check: script
minutes: 6

### concept
A media query applies rules only when a condition is true:

```css
.grid { grid-template-columns: 1fr; }             /* every screen */

@media (min-width: 768px) {                        /* and from 768px up… */
  .grid { grid-template-columns: repeat(2, 1fr); }
}
```

**Mobile first** means: the styles outside any query are the phone layout, and each `min-width` query **adds** something for a wider screen. The alternative, desktop first, starts with the wide layout and takes things away with `max-width` queries.

Why mobile first is the default answer:

- The phone layout is the simple one (one column, in source order). Simple base styles mean less to override.
- Queries only ever add, in one direction, so they do not overlap. Mixed `max-width` and `min-width` queries leave gaps, like a range of widths that no query covers.
- A slow phone gets the least CSS work.

Pick breakpoints where **your content** starts to look wrong, not from a list of devices. And remember the viewport meta from the HTML lessons: without it a phone reports about 980px and no query for small screens ever matches.

### interview
Mobile first means the base styles are for the smallest screen and min-width media queries add layout for larger ones. The base stays simple, the queries only add in one direction so they don't overlap, and I choose breakpoints where the content needs them. It depends on the viewport meta tag, or phones report a desktop width.

### task
This page was written desktop first, and someone forgot a breakpoint: a tablet gets three cramped columns.

Rewrite the layout mobile first:

- base styles (no query): 16px of page padding, one column;
- from **768px**: 32px of page padding, two columns;
- from **1024px**: three columns;
- use only `min-width` queries.

### hints
1. Start with what a phone needs and write that outside any query. Then ask what changes at 768px, and what changes at 1024px.
2. You end up with two media queries, and neither contains the word max.

## step container
title: Container queries: the component decides
kind: code
lang: css
check: script
minutes: 7

### concept
A media query asks about the **viewport**. But a component does not know where it will be placed. The same card can sit in a wide main column and in a narrow sidebar **on the same screen**. With a media query both cards get the "wide" layout, and the one in the sidebar breaks.

A **container query** asks about the size of an ancestor instead:

```css
.slot { container-type: inline-size; }       /* this element can be asked about its width */

@container (min-width: 400px) {              /* when my container is at least 400px wide */
  .card { flex-direction: row; }
}
```

- `container-type: inline-size` makes an element a **query container**. Its width can then no longer depend on its content.
- `@container` rules apply to elements **inside** a container, based on the nearest one. A container cannot query itself, which is why the card needs a wrapper.
- `container-name` lets a rule ask for a specific container: `@container sidebar (min-width: 300px)`.

Rule of thumb: **media queries for the page layout, container queries for components.**

### interview
Media queries respond to the viewport, container queries to the size of an ancestor that I mark with container-type inline-size. That lets one component adapt to the space it actually gets, so the same card can be horizontal in the main column and stacked in a narrow sidebar on the same screen. I use media queries for page layout and container queries for reusable components.

### task
The same job card appears in the wide main column and in the 280px sidebar. A media query turns both into a row on wide screens, and the sidebar card is squeezed.

Make the card respond to its **own space**:

- each card sits in a `.slot`: make the slots query containers;
- the card becomes a row (picture beside the text) when its slot is at least 400px wide, and stays stacked otherwise;
- remove the card's media query. The `.layout` media query stays.

### hints
1. The media query's rules are right, only the question is wrong. Change the at-rule so it asks about the container instead of the viewport, with a width that fits a card.
2. A container query only works when an ancestor has been declared a container. The slots need one declaration.

## step fluid-media
title: Media that never breaks the layout
kind: code
lang: css
check: script
minutes: 5

### concept
Images, videos, SVGs and code blocks have their own width. A 900px wide chart in a 327px wide column makes the whole page scroll sideways, which is the most common responsive bug on real sites.

Two small rules prevent it:

```css
img, svg, video {
  max-width: 100%;   /* never wider than the container */
  height: auto;      /* keep the aspect ratio */
}

pre {
  overflow-x: auto;  /* long lines scroll inside the block, not the page */
}
```

- `max-width: 100%` only limits. On a wide screen the image keeps its natural size. `width: 100%` would **stretch** a small image.
- `height: auto` lets the height follow the width. Without it, an image with a `height` attribute is squashed.
- Keep the `width` and `height` attributes in the HTML: the browser uses them for the aspect ratio and reserves the space before the file loads.
- For a fixed frame, `aspect-ratio: 16 / 9` with `object-fit: cover` crops instead of distorting.

To find what causes a sideways scroll, look for the element whose box is wider than the viewport: in DevTools, hover over the elements, or outline everything with `* { outline: 1px solid red; }`.

### interview
I give images, SVGs and videos max-width 100 percent and height auto, so they shrink with their container and keep their aspect ratio, and I let code blocks scroll inside themselves with overflow-x auto. Max-width only limits, width 100 percent would stretch small images. That removes the usual cause of horizontal scrolling on phones.

### task
On a phone this article scrolls sideways: the chart is 900px wide and the code block has a long line.

- The chart must never be wider than the article, and must keep its 3:1 shape.
- On a laptop the chart keeps its natural 900px: don't stretch it.
- The code block scrolls inside itself instead of widening the page.

### hints
1. The chart needs a limit, not a size. Which property caps a width without changing it when there is room?
2. When the width shrinks, the height has to follow. One value lets the browser compute it from the shape.
3. The code block should get its own horizontal scrollbar when a line is too long.
