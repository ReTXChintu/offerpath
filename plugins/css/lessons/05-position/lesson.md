---
id: position
title: Positioning and stacking contexts
order: 5
minutes: 17
interviewWeight: 3
topics: [css, position, sticky, z-index, stacking context, layout]
---

## step absolute
title: Absolute, relative to what?
kind: code
lang: css
check: script
minutes: 5

### concept
`position` takes an element out of, or shifts it within, the normal flow:

| Value | In the flow? | `top` / `right` / `bottom` / `left` are measured from |
|---|---|---|
| `static` (default) | yes | ignored |
| `relative` | yes, its space is kept | its own normal place |
| `absolute` | **no** | the nearest **positioned ancestor** |
| `fixed` | no | the viewport |
| `sticky` | yes | its scroll container, once it would scroll past |

"Positioned" means any value except `static`. An absolute element looks up through its parents for the first positioned one and uses its **padding box** as the reference. If there is none, it uses the page itself.

That is the whole trick behind every badge, tooltip and dropdown:

```css
.card  { position: relative; }               /* the reference; moves nothing */
.badge { position: absolute; top: 12px; right: 12px; }
```

`position: relative` without offsets does not move the card. Its only job here is to be the reference.

### interview
An absolutely positioned element is removed from the flow and placed relative to its nearest positioned ancestor, or the initial containing block if there is none. So I set position relative on the parent I want as the reference, which does not move it. Fixed is relative to the viewport, and sticky stays in the flow until it reaches its offset while scrolling.

### task
Each job card has a badge that belongs in **its own card's** top right corner, 12px from the edges. Now both badges sit in the corner of the page, one on top of the other.

Fix it without changing the badge's rule.

### hints
1. The badge's rule is right. What is the badge measuring its 12px from at the moment?
2. An absolute element uses its nearest positioned ancestor. No ancestor of the badge is positioned yet. Which one should be?

## step sticky
title: A sticky header, and why it does not stick
kind: code
lang: css
check: script
minutes: 6

### concept
`position: sticky` is a mix: the element is in the normal flow until scrolling would move it past an offset, and then it stays there.

```css
.bar { position: sticky; top: 0; }
```

When it "does not work", it is one of three things:

1. **No offset.** Without `top` (or `bottom`, `left`, `right`) there is nothing to stick to.
2. **An ancestor with `overflow`** other than `visible`: `hidden`, `auto` or `scroll`. Sticky sticks inside its nearest scrolling ancestor, and `overflow: hidden` makes that ancestor the scroll container, although it never scrolls. This is the most common cause, and the ancestor is often far up the tree, added to hide a horizontal scrollbar. If you need to cut off overflow without creating a scroll container, `overflow: clip` does that.
3. **The parent is not taller than the element.** A sticky element cannot leave its parent's box, so in a parent that is only as tall as itself it has no room to move.

To find cause 2, walk up the ancestors in DevTools and look at `overflow` on each.

### interview
Sticky positioning keeps an element in the flow until it reaches the offset I give it, such as top zero, and then pins it within its scroll container. When it fails, it is usually a missing offset, or an ancestor with overflow hidden, auto or scroll, which becomes its scroll container. Its parent must also be taller than the element.

### task
The bar at the top has `position: sticky`, but it scrolls away with the page. Scroll the preview to see it. There are two reasons, and both are in this file.

Make the bar stay at the top of the viewport while the page scrolls.

### hints
1. Sticky needs to know where to stick. Which property says "0px from the top"?
2. After that fix it still scrolls away. Look at the rules of the bar's ancestors: one of them turns the wrapper into a scroll container.

## step stacking
title: z-index: 9999 and still behind
kind: code
lang: css
check: script
minutes: 6

### concept
`z-index` does not compare all elements on the page. It only orders elements **inside the same stacking context**.

A stacking context is a group that is painted as one unit. Its children can never get in front of, or behind, things outside the group, whatever their `z-index`. Think of each context as a sheet of paper: you can reorder what is drawn on one sheet, but the sheets themselves are stacked by their own `z-index`.

What creates a stacking context:

- `position: relative` or `absolute` **with a `z-index`** other than `auto`;
- `position: fixed` or `sticky`;
- `opacity` below 1, `transform`, `filter`, `clip-path`;
- a flex or grid item with a `z-index`;
- `isolation: isolate`, which exists only to create one on purpose.

So the classic bug:

```css
.bar  { position: relative; z-index: 1; }   /* a context, level 1 */
.menu { position: absolute; z-index: 9999; } /* 9999, but inside level 1 */
.hero { position: relative; z-index: 2; }   /* level 2: covers the whole bar group */
```

The fix is never a bigger number on the menu. Compare the **contexts**: raise the bar's level above the hero's, or remove a context that should not exist. This is also why modals are rendered at the end of `<body>` (a portal in React): there they are in the root context, and no ancestor can trap them.

### interview
Z-index only orders elements within the same stacking context. A context is created by a positioned element with a z-index, by opacity below one, transform, filter, fixed or sticky positioning, and isolation isolate. A child with z-index 9999 cannot escape its parent's context, so I fix overlap bugs by comparing the contexts' own z-index, not by raising the child's number.

### task
The account menu has `z-index: 9999`, and the hero section still covers it.

Make the menu appear in front of the hero. Don't change the menu's rule, and keep the hero's small overlap with the bar (its negative margin) as it is.

### hints
1. The menu's 9999 only counts inside the group it belongs to. Which ancestor of the menu forms that group, and what level does the group have?
2. The hero forms a group too, with a higher level than the bar's. Change the level of one of the two groups.
