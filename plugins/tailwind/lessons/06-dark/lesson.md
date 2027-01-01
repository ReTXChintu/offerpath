---
id: dark
title: Dark mode
order: 6
minutes: 12
interviewWeight: 2
topics: [tailwind css, dark mode, contrast]
---

## step variant
title: One card, two schemes
kind: code
lang: html
check: script
minutes: 7

### concept
`dark:` is one more variant. By default it is the system's setting:

```css
@media (prefers-color-scheme: dark) {
  .dark\:bg-slate-900 { background-color: … }
}
```

The class without a prefix is the light design, `dark:` replaces it. The shades roughly mirror each other: a `slate-900` text on white becomes a `slate-100` text on `slate-900`, a `slate-200` border becomes `slate-700`.

Two things people forget:

- **Every** colour needs its pair, also borders, icons and muted text. One missing pair is a dark text on a dark card.
- Set `color-scheme` as well (`scheme-light dark:scheme-dark` on the `html` element). It switches the browser's own parts: scroll bars, form controls, date pickers.

The **sun and moon button** above the preview switches the system's setting for your page.

### interview
The dark variant compiles to a prefers-color-scheme media query by default. The unprefixed classes are the light design and every colour gets a dark pair. I check the contrast in both, because it is easy to miss a border or a muted text, and I set color-scheme so scroll bars and form controls follow.

### task
The card is only designed for light. Add the dark design and leave the light one as it is:

| | light (done) | dark |
|---|---|---|
| page (`body`) | `slate-100` | `slate-950` |
| card (`#card`) | `white`, border `slate-200` | `slate-900`, border `slate-700` |
| title (`#title`) | `slate-900` | `slate-50` |
| text (`#text`) | `slate-600` | your choice, at least 4.5:1 |
| link (`#link`) | `blue-700` | your choice, at least 4.5:1 |

### hints
1. For each colour class, add a second one with the same property, a prefix and the other shade.
2. The muted text and the link keep their hue. On a dark card they need a lighter shade, so a smaller number.

## step switch
title: A switch in the app
kind: code
lang: css
check: script
minutes: 5

### concept
Most apps let people choose. Then the system's setting is not enough: `dark:` has to follow something the app sets, a class or an attribute on `<html>`. In version 4 you redefine the variant **in CSS**:

```css
@custom-variant dark (&:where(.dark, .dark *));
```

Read it like this: `&` is the element with the utility. It must be `.dark` itself or be inside a `.dark` element. `:where()` adds no specificity, so `dark:p-4` is exactly as strong as `p-4`.

In a version 3 project the same thing was `darkMode: 'class'` in the config file.

The script that sets the attribute belongs in the `<head>`, before the page is painted, or people see a flash of the wrong theme.

### interview
By default dark follows the system. For a switch in the app I redefine the dark variant with @custom-variant so it follows a class or data attribute on the html element. I store the choice, support light, dark and system, and set the attribute in a small inline script in the head, so there is no flash of the wrong theme.

### task
The app has a switch that puts `data-theme="dark"` or `data-theme="light"` on `<html>`. The markup already uses `dark:` classes, but they still follow the system.

In `styles.css`, make `dark:` follow **the attribute**, and nothing else: with `data-theme="light"` the page is light even on a computer in dark mode.

### hints
1. The variant exists already. You define it again, with your own condition, after the import.
2. The example uses a class. Your condition is an attribute with a value, for the element itself and for everything inside it.
