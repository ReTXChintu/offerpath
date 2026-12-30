---
id: flexbox
title: Flexbox
order: 6
minutes: 22
interviewWeight: 3
topics: [css, flexbox, layout, alignment]
---

## concept
Flexbox lays out items along **one axis**: a row or a column. The container decides the direction, the spacing and the alignment; each item decides how it grows and shrinks. Use it for a bar, a toolbar, a row of buttons, the inside of a card. For rows **and** columns together, grid is the tool (next lesson).

## step row
title: A bar: logo left, links right
kind: code
lang: css
check: script
minutes: 5

### concept
`display: flex` turns the direct children into flex items in a row. Two properties on the container place them:

- **`justify-content`** distributes items along the **main axis** (the row): `flex-start`, `center`, `flex-end`, `space-between`, `space-around`, `space-evenly`.
- **`align-items`** aligns them on the **cross axis** (top to bottom in a row): `stretch` (the default), `flex-start`, `center`, `flex-end`, `baseline`.

`flex-direction: column` swaps the axes, and then `justify-content` works vertically. That is the part people mix up: the two properties follow the axis, not the screen.

**`gap`** sets the space between items. It beats margins: no space before the first or after the last item, and nothing to undo when items wrap.

```css
.bar   { display: flex; justify-content: space-between; align-items: center; }
.links { display: flex; gap: 20px; }
```

### interview
Flexbox is one-dimensional. Justify-content distributes items along the main axis and align-items aligns them on the cross axis; with flex-direction column the axes swap. I space items with gap instead of margins, so there is no extra space at the ends.

### task
Turn the header into a bar:

- the logo sits at the left edge and the three links at the right edge of the bar's padding;
- the logo and the links are centred on each other vertically (the logo's text is larger);
- the links have exactly 20px between them, set with `gap` on their container.

### hints
1. Two containers need to become flex containers: the bar, for the logo and the group of links, and the group of links, for the links.
2. On the bar, one property pushes its two items to opposite ends and another centres them on the cross axis.

## step grow
title: One item takes the rest
kind: code
lang: css
check: script
minutes: 6

### concept
Each flex item has three numbers, usually written with the `flex` shorthand:

| Property | Meaning | Default |
|---|---|---|
| `flex-grow` | its share of **free** space | `0`: don't grow |
| `flex-shrink` | its share of the **shortfall** when there is too little space | `1`: shrink |
| `flex-basis` | its starting size, before growing or shrinking | `auto`: its width or its content |

The shorthands to know:

- `flex: 1` is `1 1 0`: start from zero and share all the space. Items with `flex: 1` get equal widths.
- `flex: auto` is `1 1 auto`: start from the content's size, then share what is left.
- `flex: none` is `0 0 auto`: stay exactly the size you are.

There is a catch. A flex item will not shrink below its **minimum content size** (`min-width: auto`): for a text field that is its default width, for text with `white-space: nowrap` the whole line. So an item with `flex: 1` can still overflow its container on a small screen. `min-width: 0` on the item removes that floor.

### interview
The flex shorthand is grow, shrink and basis. Flex one means grow from a zero basis, so the item takes the remaining space; flex none keeps an item at its own size. Flex items do not shrink below their minimum content size by default, so when one overflows I set min-width zero on it.

### task
The search field is a fixed 200px, so on a laptop most of the toolbar is empty, and on a small phone the buttons are pushed off the screen.

- Let the search field take **all the space** the two buttons leave, at every width.
- The buttons keep their natural width.
- At 320 px wide nothing may stick out of the page.

### hints
1. The field should start from nothing and grow into the free space. That is one declaration with the flex shorthand, and the fixed width has to go.
2. On the small phone the field still refuses to shrink: a flex item has a minimum size that comes from its content. Which property sets that minimum, and what value removes it?

## step wrap
title: Wrapping, with gap
kind: code
lang: css
check: script
minutes: 5

### concept
By default a flex container keeps all its items on **one line** (`flex-wrap: nowrap`) and shrinks them to fit. When they cannot shrink any more, they overflow.

`flex-wrap: wrap` lets items move to a new line. Then:

- `gap` gives the same space **between items and between lines** (`gap: 8px 12px` is rows, then columns);
- each line is its own flex line: `justify-content` and growing happen per line;
- `align-content` distributes the **lines** when the container is taller than they need.

Margins on the items are the old way, and they always leave a stray gap at the end of each line. With `gap` there is nothing to compensate.

### interview
A flex container does not wrap by default, so items shrink and then overflow. With flex-wrap wrap they flow onto new lines, and gap gives equal spacing between items and between lines without leftover margins.

### task
The skill chips are on one line and run off the screen on a phone.

- Let the chips wrap onto as many lines as they need.
- Put 8px between chips, **horizontally and between the lines**, with `gap`.
- Remove the chips' right margin.

### hints
1. One property on the container allows a second line.
2. The space now comes from the container. The declaration on the items that made the space before is no longer needed.

## step truncate
title: The long title that breaks the row
kind: code
lang: css
check: script
minutes: 6

### concept
This is the flexbox bug you will meet most often in real apps. A row has an avatar, a text block with `flex: 1`, and a button. The title is set to end with "…" when it is too long:

```css
.title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
```

And yet a long title makes the row overflow, squashes the avatar and pushes the button off the screen. The ellipsis never appears.

The reason is the flex item's minimum size from the last step. The text block's minimum width is the width of its content, and with `nowrap` that is the whole title. So the block refuses to get narrower than the title, and the title is never "too long" for its box.

The fix has two parts:

- **`min-width: 0`** on the flex item that contains the text, so it may be narrower than its content. Then the title overflows its own box and the ellipsis shows.
- **`flex-shrink: 0`** (or `flex: none`) on things that must keep their size, like the avatar.

### interview
For text-overflow ellipsis inside a flex row, the flex item that holds the text needs min-width zero, because by default a flex item cannot shrink below its content's width and a nowrap line is as wide as the whole text. Fixed-size items such as avatars and icons get flex-shrink zero so they are not squashed.

### task
On a phone this job row breaks: the long title pushes the "Apply" button out of the card and squeezes the round avatar.

- The title must stay on one line and be cut off with "…" (its rule is already right).
- The avatar stays 40 by 40 px.
- The button stays inside the card.

### hints
1. The title's own rule is fine. Its parent is the flex item, and a flex item has a minimum width that comes from its content.
2. The avatar gets narrower because flex items may shrink. One declaration on the avatar turns that off.
