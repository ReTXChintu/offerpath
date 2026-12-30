---
id: units
title: Units: rem, em, percent and clamp()
order: 3
minutes: 13
interviewWeight: 2
topics: [css, units, rem, em, clamp, responsive design, accessibility]
---

## step rem-em
title: rem for type, em for what scales with it
kind: code
lang: css
check: script
minutes: 5

### concept
`px` is a fixed size. The other length units are relative to something:

| Unit | Relative to | Good for |
|---|---|---|
| `rem` | the font size of the **root** (`html`), 16px unless the user changed it | font sizes, spacing, breakpoints |
| `em` | the font size of **this element** (for `font-size`: of its parent) | padding, gaps and icons that should grow with the text beside them |
| `%` | the parent's size (which one depends on the property) | widths |
| `vw`, `vh` | 1% of the viewport's width or height | full-screen sections, fluid type |

Why not `px` for type? Some people set a larger default font size in their browser because they need it. `font-size: 16px` ignores that setting; `font-size: 1rem` follows it. WCAG asks that text can be resized to 200%.

`em` compounds: a list at `0.9em` inside a list at `0.9em` is `0.81` of the outer size. That is why `rem` is the safe default for font sizes, and `em` is kept for things that should follow the element's own text: a button whose padding is `0.5em 1em` keeps its proportions at every size.

### interview
I use rem for font sizes and spacing so they follow the user's browser font setting, and em for values that should scale with the element's own text, such as a button's padding. Em compounds through nesting, rem always refers to the root. Pixels are fine for borders and other details that should not scale.

### task
This page sets every size in `px`.

- Convert the four font sizes to `rem` (16px is `1rem`). They must look the same as now by default.
- Write the button's padding in `em`, so the large button gets more padding by itself: today both buttons have `8px 16px`, which is `0.5em 1em` for the normal one.

The checks then raise the browser's font size to 20px, as a user might, and measure again.

### hints
1. Divide each pixel value by 16 to get its rem value.
2. The padding lives in one rule, for both buttons. In em it is computed from each button's own font size, so the large one gets more.

## step percent
title: Percent of what?
kind: predict
answer: 1
minutes: 3

### concept
A percentage always refers to something, and which thing depends on the property:

- `width`, `margin-left`, `padding-left`: the **width** of the containing block.
- `height`: the **height** of the containing block, and only if that height is set explicitly. Otherwise it is ignored.
- `margin-top`, `padding-top` and their `bottom` twins: also the **width** of the containing block.
- `font-size`: the parent's font size. `line-height`: the element's own font size.
- `transform: translate(50%)`: the element's **own** size.

### task
```css
.box   { width: 400px; height: 200px; }
.child { padding-top: 50%; }
```

`.child` is an empty div inside `.box`. How tall is it?

### choices
1. 100px: half of the box's height.
2. 200px: half of the box's width.
3. 0: an empty element has no height.
4. 50px.

### why
Vertical padding and margin percentages are computed from the containing block's **width**, here 50% of 400px. That odd rule made the old "padding-top hack" possible: a box with `padding-top: 56.25%` always kept a 16:9 shape. Today you write `aspect-ratio: 16 / 9` instead.

## step clamp
title: Fluid type with clamp()
kind: code
lang: css
check: script
minutes: 5

### concept
A heading that is 24px on a phone and 48px on a laptop used to need a media query per step. `clamp()` does it in one line:

```css
font-size: clamp(1.5rem, 1rem + 2.5vw, 3rem);
/*               min     preferred     max   */
```

The browser uses the middle value, but never less than the first or more than the last. `1rem + 2.5vw` grows with the viewport's width, so the size changes smoothly instead of jumping at breakpoints.

Its relatives: `min(100%, 600px)` is "full width, but at most 600px", and `max(1rem, 2vw)` is "at least 1rem".

Two rules for fluid type:

- Keep a `rem` part in the preferred value. `font-size: 4vw` alone does not react when the user zooms or changes their font size.
- Give the limits in `rem`, for the same reason.

### interview
Clamp takes a minimum, a preferred value and a maximum. For fluid type I use a preferred value that mixes rem and viewport width, so the size grows smoothly between two limits without media queries, and I keep rem in it so zoom and the user's font size still work.

### task
The hero title jumps between four sizes with three media queries. Replace them with one `clamp()`:

- never smaller than `1.5rem` (24px);
- never larger than `3rem` (48px), which it should reach on a laptop (1280 px wide);
- growing with the viewport in between.

Delete the media queries.

### hints
1. The first and the last argument are the two limits from the task, in rem.
2. The middle argument needs a part that grows with the viewport's width, plus a fixed rem part. Try values until a 1280 px wide viewport gives 48px or more: at that width, 1vw is 12.8px.
