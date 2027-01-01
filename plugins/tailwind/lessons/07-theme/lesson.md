---
id: theme
title: The theme: design tokens in CSS
order: 7
minutes: 24
interviewWeight: 3
topics: [tailwind css, tailwind v4, design tokens, theming]
---

## step tokens
title: Tokens become utilities
kind: code
lang: css
check: script
minutes: 8

### concept
In version 4 the design system lives in CSS, in a `@theme` block. A variable's **prefix** decides which utilities it creates:

| Variable | Creates |
|---|---|
| `--color-brand` | `bg-brand`, `text-brand`, `border-brand`, `ring-brand`… |
| `--radius-card` | `rounded-card` |
| `--font-display` | `font-display` (a font family) |
| `--text-hero` | `text-hero` (a font size) |
| `--shadow-soft` | `shadow-soft` |
| `--breakpoint-tab` | the `tab:` variant |
| `--spacing` | the one step that all spacing utilities multiply |

The variables are also real custom properties on `:root`, so your own CSS and inline styles can use `var(--color-brand)`.

- Your tokens are **added** to the default ones. A name that exists is replaced.
- `--color-*: initial` removes a whole group first, when only the brand's colours should exist.
- A plain `:root` variable creates **no** utility. Use `@theme` for what should become classes and `:root` for everything else.

This is also the answer to many arbitrary values: when `bg-[#7c3aed]` appears a second time, it is a token without a name. Once it is `bg-brand`, a new brand colour is a one-line change.

### interview
In version 4 I define tokens in CSS with @theme, and the prefix of the variable decides the utilities: --color-brand gives bg-brand and text-brand, --breakpoint-tab gives a tab variant. They are custom properties too, so my own CSS can read them. An arbitrary value that shows up twice should become a token.

### task
The page's markup is finished and uses names that don't exist yet: `bg-brand`, `text-on-brand`, `rounded-card`, `font-display` and `tab:grid-cols-2`. The preview lists them.

Define the tokens in `styles.css`:

- brand colour `#6d28d9`, and `#f5f3ff` for text on it (`on-brand`);
- card radius `1.25rem`;
- display font: `Georgia, serif`;
- a breakpoint `tab` at `37.5rem` (600px).

### hints
1. All of them go in one theme block after the import. Take the part of each class name after the property, and put the right prefix in front of it.
2. The table shows the prefix for colours, radii, fonts and breakpoints. The breakpoint's value is a width, not a media query.

## step semantic
title: Names for a role, not a colour
kind: code
lang: css
check: script
minutes: 9

### concept
With `bg-white dark:bg-slate-900` on every card, the dark design is written hundreds of times. The alternative is a **semantic** token: a name for a role (`surface`, `muted`) whose value depends on the theme. The markup says `bg-surface` once and needs no `dark:`.

```css
:root               { --page: #fff; }
[data-theme="dark"] { --page: #0f172a; }

@theme inline {
  --color-page: var(--page);      /* creates bg-page, text-page… */
}
```

The word **`inline`** matters. It puts the value itself into the utility: `.bg-page { background-color: var(--page) }`, so the browser looks `--page` up **on the element**. Without it, the utility reads `--color-page`, which was computed once on `:root` with the root's value. A part of the page with its own theme (a dark footer on a light page) would then stay light.

Component kits such as shadcn/ui work exactly like this.

### interview
I separate raw colours from semantic tokens. The components use bg-surface and text-muted, and the theme decides what those are by redefining CSS variables under a data attribute, so the markup needs no dark variants. In @theme I map them with the inline option, so the variable is looked up on the element and a nested theme works too.

### task
The variables for both themes are there, and the markup uses `bg-page`, `bg-surface`, `text-ink`, `text-muted` and `border-line`. But Tailwind doesn't know these names.

Create the five colours from the variables, so that

- the page follows `data-theme` on `<html>`;
- the box with its own `data-theme="dark"` (`#inset`) is dark **also when the page is light**.

Don't repeat a colour value.

### hints
1. You need one theme line per name. Each one points to the variable that already exists.
2. If the page works but the inset box doesn't, read the last part of the idea again: where is the variable looked up?

## step custom
title: Your own utility and your own variant
kind: code
lang: css
check: script
minutes: 7

### concept
A normal class in your CSS works, but it is not a utility: `md:tap-area` doesn't exist, because variants only apply to what Tailwind knows. `@utility` registers one:

```css
@utility content-auto {
  content-visibility: auto;
}
```

Now `content-auto`, `hover:content-auto` and `lg:content-auto` all work, and the CSS is only made when a file uses the name. It also lands in the `utilities` layer, where it wins over base and component styles.

`@custom-variant` does the same for a condition. `&` is the element:

```css
@custom-variant scrolled (&:where([data-scrolled] *));
```

Before you write one, check whether it exists. Version 4 has a lot: `not-*`, `in-*`, `nth-*`, `pointer-coarse`, `inert`, `starting`.

### interview
With @utility I register my own utility, so it takes variants like the built-in ones and is only generated when used, which a plain class doesn't. @custom-variant gives a condition a name, for example hover or keyboard focus together. I look for a built-in variant first, because version 4 already has most of them.

### task
The markup uses two names that don't exist. Create them in `styles.css`:

- **`tap-area`**: a utility that makes an element at least `2.75rem` wide and high, a comfortable size for a finger. The markup uses it only on touch screens, as `pointer-coarse:tap-area`;
- **`hocus:`**: a variant for hovered **or** focused with the keyboard.

### hints
1. The first is a utility, not a class: the variant in front of it only works when Tailwind knows the name.
2. A minimum size needs two declarations, one per axis.
3. A variant's condition can be a selector list. Write the element with each of the two states, with a comma between them.
