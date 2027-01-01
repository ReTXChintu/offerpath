---
id: responsive
title: Responsive variants
order: 4
minutes: 10
interviewWeight: 3
topics: [tailwind css, responsive design, mobile first, container queries]
---

## step meaning
title: What sm: really means
kind: predict
minutes: 3
answer: 3

### concept
A **variant** is a prefix that wraps a utility in a condition. The responsive ones are `min-width` media queries:

| Variant | Applies from | CSS |
|---|---|---|
| (none) | every width | |
| `sm:` | 40rem (640px) | `@media (width >= 40rem)` |
| `md:` | 48rem (768px) | `@media (width >= 48rem)` |
| `lg:` | 64rem (1024px) | `@media (width >= 64rem)` |
| `xl:` | 80rem (1280px) | `@media (width >= 80rem)` |
| `2xl:` | 96rem (1536px) | `@media (width >= 96rem)` |

So Tailwind is **mobile first**: a class without a prefix is for every screen, phones included, and a prefix **adds** something from that width up. `sm:` does not mean "on small screens". It means "from 640px". This is the most common mistake with Tailwind.

There is also `max-md:` (below 768px) and `md:max-lg:` for a range. You need them rarely.

### interview
Tailwind's breakpoints are min-width queries, so it is mobile first: unprefixed classes apply everywhere, and md: means from 768 pixels up. The classic mistake is reading sm: as on small screens, when it is the opposite: phones are the unprefixed case.

### prompt
Someone wants a menu button on phones only and writes `<button class="sm:block hidden">`. What happens?

### choices
1. The button shows on phones only, as wanted
2. The button never shows
3. The button shows at every width
4. The button is hidden on phones and shows from 640px up

### why
Without a prefix, `hidden` applies everywhere, so a phone hides it. `sm:block` shows it from 640px up. That is the opposite of the plan. The right version is visible by default and hidden from a breakpoint: `sm:hidden`. The order inside the `class` attribute doesn't matter.

## step columns
title: One, two, three columns
kind: code
lang: html
check: script
minutes: 7

### concept
Read a responsive class list like a mobile-first style sheet: the unprefixed classes are the phone, then each prefix changes a few things.

```html
<section class="p-4 md:p-8">
```

is

```css
section { padding: 1rem; }
@media (width >= 48rem) { section { padding: 2rem; } }
```

Any utility takes any variant, so the same works for font sizes, `hidden`, `flex-row` or `order-2`.

When a **component** should answer to its own space instead of the window, mark its wrapper with `@container` and use the variants with an at sign: `@md:flex-row` is a container query. They have their own scale: `@md` is 28rem, because containers are narrower than screens.

### interview
I write the phone layout without prefixes and add changes at the breakpoints where the content needs them. For components that live in different places I use container variants: @container on the wrapper and @md: on the children, so a card answers to its column instead of the window.

### task
Make the page responsive, mobile first:

- **phones**: one column, 1rem of page padding, title 1.5rem;
- **from 48rem** (768px): two columns, 2rem of page padding;
- **from 64rem** (1024px): three columns, and the **first card takes two** of them;
- **from 48rem** the title is 2.25rem (`text-4xl`).

### hints
1. Write the phone version first with no prefix at all, and check it in the preview at Phone.
2. Only list what changes. The three columns replace the two from the larger breakpoint on, so you don't have to undo anything.
3. The first card spans two columns only where there are three, so that class needs a prefix as well.
