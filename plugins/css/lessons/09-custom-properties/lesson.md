---
id: custom-properties
title: Custom properties and theming
order: 9
minutes: 16
interviewWeight: 3
topics: [css, custom properties, css variables, theming, dark mode, design tokens]
---

## step tokens
title: One source for each colour
kind: code
lang: css
check: script
minutes: 6

### concept
A **custom property** is a value you name yourself. It starts with two dashes and is read with `var()`:

```css
:root {
  --accent: #7896f8;
  --radius: 12px;
}

.btn  { background: var(--accent); border-radius: var(--radius); }
.link { color: var(--accent); }
```

`:root` is the `html` element, so everything below inherits the value. Change `--accent` once and every use follows.

How they differ from Sass variables, which interviewers like to ask:

- They exist **at runtime**, in the browser. JavaScript can read and set them (`element.style.setProperty('--accent', 'red')`), and DevTools shows them.
- They **inherit and cascade** like any property. An element can redefine a property for itself and its descendants.
- They can change in a **media query** or with a class, which is what makes theming possible.

`var(--gap, 16px)` takes a fallback, used when the property is not defined. Names are case sensitive.

These named values are a design system's **tokens**: components refer to `--accent` and `--surface`, never to a hex code.

### interview
Custom properties are variables that live in the browser: they inherit, cascade, can be redefined on any element or in a media query, and can be read and set from JavaScript. Sass variables are replaced at build time and are gone in the browser. I define design tokens on root and components only use var, which is what makes theming a matter of changing the tokens.

### task
Three colours are repeated all over this file. Give each one a name on `:root` and use the name everywhere:

- `--accent` for `#7896f8` (the button's background, the link's colour, the badge's border);
- `--surface` for `#171c27` (the card's background);
- `--muted` for `#a9b2c3` (the secondary text).

The page must look exactly as before. The checks then change `--accent` and `--surface` on the page and expect every use to follow.

### hints
1. Declare the three properties once, in a rule for the root element, each with the colour it replaces.
2. Then search the file for each hex code. Every place that still has one should read the property instead.

## step scope
title: Predict: who gets which value?
kind: predict
answer: 1
minutes: 3

### concept
A custom property is inherited like `color`. An element uses the value from the **nearest ancestor that sets it** (or from itself), which lets you restyle one part of a page by redefining a token there.

### task
```css
:root        { --accent: blue; }
.card        { --accent: green; }
.promo .btn  { --accent: red; }
.btn         { background: var(--accent); }
```

```html
<button class="btn">A</button>
<div class="card">
  <button class="btn">B</button>
</div>
<div class="card promo">
  <button class="btn">C</button>
</div>
```

Which backgrounds do A, B and C get?

### choices
1. Blue, blue, blue: a custom property is global.
2. Blue, green, red.
3. Blue, green, green.
4. Red, red, red: the last definition wins.

### why
A is outside any card, so it inherits `blue` from the root. B is inside `.card`, which redefines the property as `green` for its subtree. For C, the rule `.promo .btn` sets the property **on the button itself**, and a value set on the element beats an inherited one, so it is `red`. This is how component libraries offer theming: `--btn-bg` is a public knob you can set from outside.

## step theme
title: A dark and a light theme
kind: code
lang: css
check: script
minutes: 7

### concept
When every colour is a token, a theme is just another set of token values. The usual setup has three parts:

```css
:root {                                  /* 1. the default theme */
  color-scheme: dark;
  --bg: #0f131b;
  --text: #e6e9ef;
}

@media (prefers-color-scheme: light) {   /* 2. follow the system… */
  :root:not([data-theme]) {              /*    …unless the user chose a theme */
    color-scheme: light;
    --bg: #f4f6fa;
    --text: #0f1626;
  }
}

[data-theme='light'] {                   /* 3. the user's explicit choice */
  color-scheme: light;
  --bg: #f4f6fa;
  --text: #0f1626;
}
```

- **`prefers-color-scheme`** reports the system setting. Respect it by default.
- An attribute on `<html>` (set by your theme switch and saved in `localStorage`) must **win over** the system setting, in both directions. That is what `:not([data-theme])` is for.
- **`color-scheme`** tells the browser which scheme the page uses, so that form controls, scrollbars and the default canvas match. Without it you get white scrollbars on a dark page.
- Check contrast in **both** themes. A grey that works on dark often fails on white.

The newer `light-dark(#0f1626, #e6e9ef)` function picks a value by the element's `color-scheme`, which removes the duplicated block in browsers that support it.

### interview
I define colours as custom properties and switch themes by redefining them: a default set on root, the same properties under prefers-color-scheme for the system setting, and an attribute on the html element for the user's own choice, which wins. I set the color-scheme property so native controls and scrollbars match, and I check contrast in both themes.

### task
This page has dark tokens only. Add a light theme with these values:

| Token | Light value |
|---|---|
| `--bg` | `#f4f6fa` |
| `--surface` | `#ffffff` |
| `--text` | `#0f1626` |
| `--muted` | `#465166` |
| `--accent` | `#1f4fd8` |
| `--on-accent` | `#ffffff` |

- The light values apply when `<html>` has `data-theme="light"`.
- They also apply when the system prefers light **and** `<html>` has no `data-theme` attribute. With `data-theme="dark"` the page stays dark.
- Set `color-scheme` to match: `dark` by default, `light` in the light theme.

The components below the tokens must not change.

### hints
1. You need the six light values in two places: once for the attribute, once for the system preference.
2. In the media query, the selector must match the root only when it has no data-theme attribute at all. A pseudo-class that negates an attribute selector does that.
3. color-scheme is an ordinary property: one declaration in the default block, one in each light block.
