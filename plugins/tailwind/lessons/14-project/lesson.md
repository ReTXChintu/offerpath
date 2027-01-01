---
id: project
title: Project: a pricing page from a design spec
order: 14
minutes: 35
interviewWeight: 3
project: true
topics: [tailwind css, design tokens, responsive design, dark mode, accessibility]
---

## concept
You get a written spec, as you would from a designer, and build the page in three steps: the **tokens**, the **layout**, then the **details** that make it feel finished. Each step starts from the result of the one before.

The page has a light and a dark theme from one set of names, so the markup has no `dark:` at all. Read a step's whole spec before you write the first class.

## step tokens
title: The tokens
kind: code
lang: css
check: script
minutes: 9

### concept
Start with the names. When the tokens are right, the rest of the work is reading the spec aloud: "a surface with a line around it" is `bg-surface border border-line`.

### interview
From a design spec I first take the tokens: the colours by role in each theme, the radii and the type sizes. I put them in the theme before I build a component, so the markup uses names from the design and the dark theme is only a second set of values.

### task
Write the theme in `styles.css`. The page in `index.html` is a sample that uses every name.

| Role | Light (default) | Dark (`data-theme="dark"`) |
|---|---|---|
| `page` | `#f8fafc` | `#0b1120` |
| `surface` | `#ffffff` | `#151e32` |
| `ink` | `#0f172a` | `#f1f5f9` |
| `muted` | `#475569` | `#a3b1c6` |
| `line` | `#cbd5e1` | `#33415c` |
| `accent` | `#4338ca` | `#a5b4fc` |
| `on-accent` | `#ffffff` | `#1e1b4b` |

- Each role is a colour utility: `bg-page`, `text-ink`, `border-line` and so on.
- A part of the page can have its own `data-theme`, as in the sample's last box.
- `rounded-plan` is `1rem`.
- `text-price` is `2.5rem`.
- The dark theme also sets `color-scheme` to dark, so scroll bars and form controls follow.

### hints
1. This is the semantic tokens step with more names. Two rules hold the values, one theme block gives them to Tailwind.
2. The box with its own theme only works when the utilities look the variable up on the element. One word in the theme block does that.
3. The box may also need light values again inside a dark page. An attribute selector can stand next to the root in the same rule.
4. The radius and the text size don't change with the theme. They can be plain values.

## step layout
title: The layout
kind: code
lang: html
check: script
minutes: 14

### concept
From the outside in: page padding, the grid, one card, then copies. Check the phone first.

For buttons that line up at the bottom of cards with different amounts of text, make the card a column and let the button take the free space above it, with an automatic margin.

### interview
I build from the outside in and mobile first: the grid, then one card, then the variation for the highlighted one. Cards in a grid row are equally high by default, and to line up their buttons I make each card a flex column and give the button an automatic top margin.

### task
Style the page. The theme from the step before is in `styles.css` (a tab to read). Use its names for all colours.

**Page** (`#page`)
- padding 1rem, from `md` 2rem; background `page`, text `ink`.

**Plans** (`#plans`)
- one column on phones and tablets, **three from `lg`**, gap 1.5rem.

**Each plan** (`article`)
- background `surface`, a 1px `line` border, radius `plan`, padding 1.5rem;
- the price (`.price`) in size `price`, weight 700;
- the features in `muted`, 0.5rem between them, 1.5rem below the price;
- all three buttons are full width, and on a laptop they **line up at the bottom**.

**The Team plan** (`#team`)
- a 2px `accent` border;
- **first** on phones and tablets, in the middle from `lg`. Don't move it in the HTML;
- its button (`#buy-team`) has the background `accent` with text `on-accent`. The others have a 1px `line` border.

### hints
1. Write the grid and one card, check the phone, and copy the card's classes to the others.
2. For the buttons: the card is a column, and the button gets an automatic margin above it. The features need their distance from the price, not from the button.
3. An order utility moves an item to the front. It needs to be undone where the three columns start.

## step finish
title: States, themes and the yearly price
kind: code
lang: html
check: script
minutes: 12

### concept
What reviewers try after the first look: the Tab key, the dark theme, and every control. The switch between monthly and yearly prices needs **no script**. Two radio buttons hold the state, and CSS can ask an ancestor what is checked inside it:

```html
<section class="group">
  <input type="radio" id="km">
  <p class="group-has-[#km:checked]:hidden">In miles</p>
</section>
```

`group-has-[…]` becomes `.group:has(#km:checked) …`. With `hidden` on the version that isn't chosen, a screen reader hears only one price as well.

### interview
For small state like a monthly and yearly toggle I can use radio buttons and the has selector: the ancestor knows which one is checked and shows the matching price, without JavaScript. It stays a real form control, so the keyboard and screen readers work. When other parts of the app need the value, I use state in the component instead.

### task
Finish the page:

- **Prices**: with *Yearly* checked, only the elements with the class `yearly` show. With *Monthly* checked, only those with the class `monthly`. Use utilities, and never show both;
- **Focus**: every button shows a focus indicator of at least 2px with the keyboard, in both themes;
- **Hover**: the *Team* button changes its background or its opacity;
- **The check marks** (`✓`) are decoration: a screen reader should not read them;
- **Contrast**: all text reaches 4.5:1 in both themes. One text on the page doesn't.

### hints
1. The section is already marked as the group. Both kinds of price need a rule for the moment when they should not show.
2. The marks are in elements of their own. An attribute takes them out of the accessibility tree.
3. For the contrast, look for a colour that isn't one of the theme's names.
4. An outline in the accent colour is visible on both themes, when there is some distance between it and the button.
