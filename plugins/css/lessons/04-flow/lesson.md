---
id: flow
title: display and normal flow
order: 4
minutes: 8
interviewWeight: 2
topics: [css, display, inline, block, inline-block, visibility]
---

## step display
title: block, inline and inline-block
kind: code
lang: css
check: script
minutes: 5

### concept
Before flexbox and grid do anything, the browser lays elements out in **normal flow**. Each element's `display` decides how it takes part:

| | `block` | `inline` | `inline-block` |
|---|---|---|---|
| Starts on a new line | yes | no | no |
| Width | fills its container | as wide as its content | as wide as its content |
| `width` and `height` | apply | **ignored** | apply |
| Top and bottom margin | apply | **ignored** | apply |
| Top and bottom padding | apply | drawn, but **pushes nothing away** | apply |

By default `div`, `p`, `h1`–`h6`, `section` and `li` are block; `span`, `a`, `strong` and `img` are inline (an `img` behaves like inline-block, since it has a size).

So two classic bugs have the same cause:

- "My `width` does nothing on this `span`": it is inline.
- "The padding of my links overlaps the line above": inline padding is painted, but takes no vertical space.

### interview
Block elements start on a new line and fill the width; width, height and vertical margins apply. Inline elements flow in the text, and width, height and vertical margins are ignored. Inline-block flows in the line like inline but accepts a size and vertical margins like a block.

### task
Two parts of this page ignore their CSS, because their elements are inline:

- the three **menu links** should each fill a whole row of the menu, one under the other. Now they sit on one line and their padding overlaps;
- the three **tags** should stay next to each other on one line, but take the `width` and `height` the CSS gives them (96 by 32 px).

Change only the `display` of the links and of the tags.

### hints
1. Read the table in the lesson with each of the two wishes in mind: one wants its own line and the full width, the other wants a size while staying in the line.
2. The links need the value that fills the container. The tags need the value that is a mix of the other two.

## step hide
title: Three ways to hide
kind: predict
answer: 3
minutes: 3

### concept
"Hide this element" can mean three different things, and CSS has one property for each:

| | Takes up space | Can be clicked or focused | Read by screen readers |
|---|---|---|---|
| `display: none` | no | no | no |
| `visibility: hidden` | **yes** | no | no |
| `opacity: 0` | **yes** | **yes** | **yes** |

The fourth case, text that only screen readers should get (the name of an icon button), uses none of them: it is the "visually hidden" pattern, a 1px clipped box that stays in the accessibility tree.

### task
Which statement is true?

### choices
1. `display: none` keeps the element's space in the layout.
2. `visibility: hidden` removes the element from the layout, so the content below moves up.
3. `opacity: 0` hides the element from screen readers and from the mouse.
4. `visibility: hidden` keeps the element's space, and the element cannot be clicked or focused.

### why
`visibility: hidden` leaves an empty hole where the element was, and the element takes no part in interaction or in the accessibility tree. `display: none` removes the box completely. `opacity: 0` only makes the element see-through: it is still there for the mouse, the keyboard and screen readers, which is why an "invisible" button with `opacity: 0` can still be clicked by accident.
