---
id: layout
title: Flexbox and grid with utilities
order: 3
minutes: 13
interviewWeight: 3
topics: [tailwind css, flexbox, css grid]
---

## step truncate
title: The row that breaks
kind: code
lang: html
check: script
minutes: 7

### concept
The flexbox you know, one class per declaration:

| Class | CSS |
|---|---|
| `flex`, `flex-col`, `flex-wrap` | `display: flex`, `flex-direction: column`, `flex-wrap: wrap` |
| `items-center`, `justify-between` | `align-items`, `justify-content: space-between` |
| `flex-1` | `flex: 1` (take the free space) |
| `shrink-0` | `flex-shrink: 0` (keep your size) |
| `min-w-0` | `min-width: 0` (may become smaller than your content) |
| `ml-auto` | `margin-left: auto` (push away from what is before) |
| `gap-4` | `gap: 1rem` |

`truncate` is three declarations in one: `overflow: hidden; text-overflow: ellipsis; white-space: nowrap`.

And the trap from the CSS lab is still there, because Tailwind changes nothing about how CSS works: a flex item doesn't shrink below its content, so `truncate` inside a flex item does nothing until that item may shrink.

### interview
Tailwind doesn't change flexbox, it only shortens it. The bug I look for in a row with a long text is the same: the flex item has min-width auto, so truncate never triggers. The item that holds the text gets flex-1 and min-w-0, and the fixed parts next to it, the icon and the button, get shrink-0.

### task
On a phone this row falls apart: the long file name pushes the button out and squashes the icon. Fix the layout:

- icon, text and button in one row, centred vertically, with 0.75rem between them;
- the text block takes the free space, and the name is cut with an ellipsis when it is too long;
- the icon keeps its 40px and the button its full size at every width;
- on a laptop the button sits at the right edge of the row.

### hints
1. Start with the container: a flex row, its alignment and its gap.
2. Two items must never shrink. One item takes what is left.
3. If the ellipsis doesn't show, ask which element is a flex item. The name is inside one, and that one refuses to become narrower than its text.

## step cards
title: Cards that decide their own columns
kind: code
lang: html
check: script
minutes: 6

### concept
| Class | CSS |
|---|---|
| `grid` | `display: grid` |
| `grid-cols-3` | `grid-template-columns: repeat(3, minmax(0, 1fr))` |
| `col-span-2` | `grid-column: span 2 / span 2` |
| `gap-x-4`, `gap-y-8` | `column-gap`, `row-gap` |
| `place-items-center` | `place-items: center` |

`grid-cols-3` is always three columns. For "as many as fit" there is no named utility, so this is a **good** use of an arbitrary value: square brackets hold any CSS value, with an underscore where CSS has a space.

```html
<ul class="grid grid-cols-[200px_1fr]">
```

writes `grid-template-columns: 200px 1fr`. A class name can't contain a space, because a space ends it.

### interview
grid-cols-n gives n equal columns with minmax zero, so long content can't blow them up. For a card grid that decides by itself I use an arbitrary value with repeat, auto-fit and minmax. That is what the square brackets are for: real CSS that has no name on the scale, written with underscores instead of spaces.

### task
Lay the product cards out as a grid that needs **no breakpoints**:

- as many columns as fit, each at least **14rem** wide, sharing the leftover space;
- a gap of 1.5rem.

With the page's padding that gives 1 column on a phone, 3 on a tablet and 5 on a laptop.

### hints
1. In plain CSS this is one line for the columns, with repeat, auto-fit and minmax. Write that line first.
2. Put the value in square brackets after the columns utility. Where the CSS value has a space, a class name needs another character.
