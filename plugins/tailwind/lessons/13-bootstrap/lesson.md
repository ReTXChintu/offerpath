---
id: bootstrap
title: Bootstrap, in the projects you inherit
order: 13
minutes: 12
interviewWeight: 1
topics: [bootstrap, tailwind css, css grid]
---

## step grid
title: Reading a Bootstrap grid
kind: predict
minutes: 5
answer: 1

### concept
Bootstrap (version 5 today) is the other way to build a CSS framework. It gives you **finished components**: `btn btn-primary`, `card`, `navbar`, `modal`, with JavaScript for the ones that open and close. You will meet it in admin panels, internal tools and older projects.

| | Bootstrap | Tailwind |
|---|---|---|
| You get | components with a look | utilities without a look |
| Fast for | a standard admin page | a design of your own |
| To look different | override its Sass variables and its CSS | nothing to override |
| JavaScript | included for modals, dropdowns, tabs | none, bring your own |
| CSS size | the whole library, unless you import parts | only what you use |

Its layout is a **twelve-column grid made with flexbox**:

- `row` is the line, `col-6` takes 6 of 12 columns, so half;
- `col-md-4` takes 4 of 12 **from** the `md` breakpoint up. It is mobile first, like Tailwind;
- the breakpoints are `sm` 576px, `md` 768px, `lg` 992px, `xl` 1200px and `xxl` 1400px. Not the same as Tailwind's;
- `g-3` is the gutter.

It has utilities as well, and some have the **same name with another value**: in Bootstrap `mb-3` is `1rem`, in Tailwind `0.75rem`. `p-5` is `3rem` there and `1.25rem` here.

### interview
Bootstrap ships ready components with their own look and JavaScript, Tailwind ships low-level utilities and no look. Bootstrap is quick for a standard admin interface, and costs you when the design is custom, because you override it. Its grid is twelve flexbox columns, and col-md-4 means a third from the medium breakpoint up. When I move a project from one to the other I do it page by page, and I watch for names that exist in both with different values.

### prompt
Six cards have the class `col-12 col-md-6 col-lg-4`. How many are in one row on a screen that is 800px wide?

### choices
1. One
2. Two
3. Three
4. Six

### why
800px is above `md` (768px) and below `lg` (992px), so `col-md-6` decides: 6 of 12 columns is half a row. On a phone `col-12` gives one per row, and from 992px `col-lg-4` gives three.

## step translate
title: From Bootstrap to Tailwind
kind: code
lang: html
check: script
minutes: 7

### concept
Translate the **result**, not the names:

- `row` with `col-md-6 col-lg-4` children becomes **one** grid on the parent, `md:grid-cols-2 lg:grid-cols-3`. The children need no classes.
- `d-flex justify-content-between align-items-center` is `flex justify-between items-center`.
- `card` and `btn btn-primary` are looks, so you write them out, and make a component if they repeat.
- For spacing look up the value: Bootstrap's 1 to 5 are 0.25, 0.5, 1, 1.5 and 3rem.

### interview
I translate what the page looks like instead of replacing class names one by one. The twelve-column row becomes a CSS grid on the parent, the components become our own components, and spacing needs care, because mb-3 is one rem in Bootstrap and three quarters of a rem in Tailwind.

### task
This page still has its Bootstrap classes, and only a few of them mean anything to Tailwind. Rewrite them so it looks like it did:

- **the bar** (`d-flex justify-content-between align-items-center mb-3`): title left, button right, centred on each other, with Bootstrap's `mb-3` below;
- **the button** (`btn btn-primary`): background `blue-600`, white text, 0.375rem by 0.75rem of padding, radius 0.375rem;
- **the cards** (`row g-3`, `col-md-6 col-lg-4`): one, two (from `md`) and three columns (from `lg`, with Tailwind's breakpoints), with Bootstrap's `g-3` as the gap;
- **each card** (`card p-3`): a 1px `slate-300` border, radius 0.375rem, and Bootstrap's `p-3`.

### hints
1. Bootstrap's step 3 is 1rem everywhere it appears here. Which step is that in Tailwind?
2. You can drop the column classes from the children when their parent is a grid.
3. The padding of the button isn't a whole step on one axis. The scale has halves.
