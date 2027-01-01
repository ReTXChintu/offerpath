---
id: scales
title: Scales: spacing, type and colour
order: 2
minutes: 13
interviewWeight: 2
topics: [tailwind css, design tokens, typography]
---

## step spacing
title: Back on the scale
kind: code
lang: html
check: script
minutes: 6

### concept
All spacing utilities multiply one number. `--spacing` is `0.25rem`, and the class says how many of them:

```css
.p-4   { padding: calc(var(--spacing) * 4); }    /* 1rem */
.gap-3 { gap: calc(var(--spacing) * 3); }        /* 0.75rem */
.h-10  { height: calc(var(--spacing) * 10); }    /* 2.5rem */
```

So padding, margin, gap, width, height and offsets all share one scale, and in version 4 any whole number works, also `h-13` or `mt-29`. Halves and quarters work too: `p-1.5`.

When a value is not on the scale you can write it yourself in square brackets, an **arbitrary value**: `p-[13px]`. It is there for real exceptions. When a page is full of them, nobody is using the scale any more:

- `p-[16px]` is `p-4`, written so that it ignores the user's font size;
- `mt-[13px]` is almost always a `mt-3` (12px) measured from a screenshot.

Sizes: `w-*` and `h-*`, or `size-10` for both. `max-w-md` and its family are named widths, from a scale of container sizes.

### interview
Every spacing utility is a multiple of one variable, a quarter of a rem, so paddings, gaps and sizes share one scale. Arbitrary values in square brackets are for real exceptions. If I see many in a review, either the design has values that should be tokens, or someone is copying pixels from a mock-up.

### task
This toolbar was measured from a screenshot, in pixels. Put it back on the scale. Every size becomes the **nearest whole step** (4px each), and no class has square brackets any more:

- the bar: `p-[13px]` and `gap-[11px]`;
- the avatar: 41px by 41px;
- the button: `px-[17px]` and `py-[7px]`.

### hints
1. Divide the pixels by four and round to the nearest whole number. 13 divided by 4 is a little more than 3.
2. The avatar needs one number for its width and its height, and there is a utility that sets both.

## step type
title: Type that can be read
kind: code
lang: html
check: script
minutes: 7

### concept
A text size in Tailwind is a pair. `text-sm` sets the font size **and** a line height that goes with it. To choose another line height, add it after a slash: `text-sm/6` is `0.875rem` text on `1.5rem` lines.

| Class | CSS |
|---|---|
| `text-base/7` | `font-size: 1rem; line-height: 1.75rem` |
| `font-medium` / `font-bold` | `font-weight: 500` / `700` |
| `tracking-tight` / `tracking-wide` | `letter-spacing: -0.025em` / `0.025em` |
| `max-w-prose` | `max-width: 65ch`, a comfortable line length |
| `uppercase`, `italic`, `underline` | what they say |

The colours are 26 hues in eleven shades, from 50 (almost white) to 950 (almost black). The shades are perceptual: `slate-400` and `red-400` look about equally light. On a dark background readable body text is around 200 to 400. On white it is 600 and darker.

A slash after a colour is its opacity: `bg-black/50`, `text-white/80`.

### interview
A text size utility sets the font size together with a fitting line height, and I can override the line height after a slash. For colour I pick by shade: about 600 or darker on white, 400 or lighter on a near-black background, and I check the contrast ratio, because a class name doesn't guarantee 4.5 to 1.

### task
An article intro is hard to read. Fix it with classes:

- **the kicker** (`#kicker`): 0.875rem, weight 500, capitals, letter spacing 0.025em;
- **the title** (`#title`): 1.875rem (`text-3xl`), weight 700, letter spacing -0.025em;
- **the text** (`#text`): 1rem on lines of 1.75rem, at most 65 characters wide;
- the kicker and the text are too dark for this background. Give them lighter shades of the same grey, so that each reaches a contrast of **4.5:1**.

### hints
1. The first three points are one class per value. The line height can be written together with the text size.
2. On a dark background a lighter shade is a smaller number. Try two or three and watch the check.
3. There is a named maximum width meant for paragraphs of prose.
