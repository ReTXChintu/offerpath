---
id: box-model
title: The box model and margin collapse
order: 2
minutes: 13
interviewWeight: 3
topics: [css, box model, box-sizing, margin collapse, layout]
---

## step box-sizing
title: box-sizing: what width means
kind: code
lang: css
check: script
minutes: 5

### concept
Every element is a box with four parts, from the inside out: **content**, **padding**, **border**, **margin**.

The question that trips everyone once: what does `width` measure?

| `box-sizing` | `width: 300px` means | A 300px box with 20px padding and a 2px border is |
|---|---|---|
| `content-box` (the default) | the **content** only | 344 px wide |
| `border-box` | content + padding + border | 300 px wide |

With the default, two columns of `width: 50%` plus any padding are wider than 100%, so the second one wraps or overflows. That is why nearly every project starts with:

```css
*,
*::before,
*::after {
  box-sizing: border-box;
}
```

Now a width is the size you see, and padding goes inside it. Margin is never part of the width in either model.

In DevTools, the Computed panel draws the four parts of the selected element with their sizes.

### interview
The box model is content, padding, border and margin. With the default content-box, width is only the content, so padding and border are added on top. With border-box, width includes padding and border, which makes sizes predictable, so I set it on every element and pseudo-element at the top of the style sheet. Margin is outside the box in both.

### task
The two columns are `width: 50%` each, but they don't fit beside each other: their padding and border are added to the 50%.

Make `width` include padding and border **for every element and for `::before` and `::after`**, with one rule at the top of the file. Don't change the columns' width, padding or border.

### hints
1. The columns are fine. What needs to change is what the word width means.
2. One selector matches every element. Two more, in the same rule, match the pseudo-elements before and after each element.

## step collapse
title: Predict the gap
kind: predict
answer: 1
minutes: 3

### concept
Vertical margins of blocks that touch **collapse**: instead of adding up, the larger one wins. It happens:

- between two siblings (the bottom margin of one, the top margin of the next);
- between a parent and its **first or last child**, when no padding, border or content separates their edges: the child's margin then sticks out of the parent.

It never happens horizontally, never inside a flex or grid container, and never across padding or a border.

### task
```css
h1 { margin-bottom: 24px; }
p  { margin-top: 16px; }
```

```html
<h1>Frontend jobs</h1>
<p>12 open positions.</p>
```

How much space is there between the heading and the paragraph?

### choices
1. 40px: the two margins add up.
2. 24px: the margins collapse and the larger one wins.
3. 16px: the later rule wins.
4. 8px: the difference between the two.

### why
Adjacent vertical margins of blocks collapse to the larger of the two, here 24px. This is deliberate: a list of paragraphs with `margin: 1em 0` gets an even 1em between them instead of 2em. If the two elements were items of a flex or grid container, nothing would collapse and the gap would be 40px, which is one reason people now space things with `gap` instead of margins.

## step contain-margin
title: The margin that escapes its parent
kind: code
lang: css
check: script
minutes: 5

### concept
The surprising case of margin collapse is parent and first child. If the parent has no padding and no border at its top edge, the child's top margin **collapses through** it and ends up outside the parent:

```css
.card    { background: navy; }      /* no padding, no border */
.card h2 { margin-top: 32px; }      /* pushes the whole card down by 32px */
```

The card moves down, and the heading sits flush against the card's top edge. You wanted space **inside** the card.

Ways to keep the margin inside:

- **`display: flow-root`** on the parent. It makes the parent a new **block formatting context**, which contains its children's margins (and its floats). It has no side effects.
- Any `padding` or `border` on that edge.
- Making the parent a flex or grid container, where margins never collapse.

`overflow: hidden` also creates a block formatting context, which is why it "fixes" this, but it clips anything that sticks out (shadows, dropdowns, focus outlines). `flow-root` exists so you don't need that trick.

### interview
A child's top margin collapses through its parent when nothing separates their edges, so the margin appears outside the parent. I keep it inside by making the parent a block formatting context with display flow-root, or with padding, or by using flex or grid, where margins don't collapse. I avoid overflow hidden for this because it clips content.

### task
The card's heading has a 32px top margin, meant as space inside the card. Instead it pushes the whole card away from the bar above, and the heading touches the card's top edge.

Make the card contain its children's margins: the card should touch the bar, with the 32px above the heading inside it. Don't change the heading's margin, and don't use `overflow`.

### hints
1. Look at the preview: where does the 32px gap appear, and where did you want it?
2. A value of the display property exists for exactly this: it makes the element the root of a new flow.
