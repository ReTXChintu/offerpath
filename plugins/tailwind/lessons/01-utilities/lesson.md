---
id: utilities
title: Utility classes, and what they cost
order: 1
minutes: 16
interviewWeight: 3
topics: [tailwind css, utility classes]
---

## concept
Tailwind is a large set of small CSS classes. Each one sets one thing: `p-4` is a padding, `flex` is `display: flex`. You know the CSS already, so in this lab the question is always the same: **which CSS is this?**

How the lab works:

- Your classes are compiled by the **real Tailwind 4 compiler**, in the app and offline. Under the preview, open **The CSS Tailwind made from your classes** to see every rule. Use it all the time: it answers "which CSS is this?" for any class.
- One part is ours: the search for class names in your files. In a real project a fast native scanner does it. Ours follows the same rules.
- You edit the inside of a page, like a component. The style sheet is one line, `@import "tailwindcss";`, until a step shows you a `styles.css`.
- The checks read the rendered page, not your class names. Any classes that give the right page pass.
- The preview tells you when a class has no CSS. The real tools say nothing about it (an editor extension helps).

## step read
title: Which CSS is this?
kind: predict
minutes: 3
answer: 2

### concept
A class name is a short way to write a declaration:

| Class | CSS |
|---|---|
| `p-4` | `padding: 1rem` |
| `px-4` | `padding-inline: 1rem` (left and right) |
| `py-2` | `padding-block: 0.5rem` (top and bottom) |
| `mt-6` | `margin-top: 1.5rem` |
| `w-full` | `width: 100%` |
| `text-sm` | `font-size: 0.875rem`, and a line height that suits it |
| `font-semibold` | `font-weight: 600` |

The number is a **step on a scale**, not pixels: one step of spacing is `0.25rem`, which is 4px at the browser's default font size.

Tailwind also starts every page with a small reset called **Preflight**: no margins on headings and paragraphs, `box-sizing: border-box` everywhere, headings with the same size as text, lists without bullets. That is why an `h1` looks like plain text until you style it.

### interview
A Tailwind class is a short name for one or a few CSS declarations, and the values come from a scale: one spacing step is a quarter of a rem. So px-4 is one rem of padding on the left and right. It also ships a reset, Preflight, that removes default margins and heading sizes, so everything I see is something I set.

### prompt
A button has `class="px-6 py-3"`. How much padding does it get, at the default font size?

### choices
1. 6px left and right, 3px top and bottom
2. 6px top and bottom, 3px left and right
3. 24px left and right, 12px top and bottom
4. 24px top and bottom, 12px left and right

### why
One step is 0.25rem, so 4px. Six steps are 24px and three are 12px. The x is the horizontal axis (left and right), the y the vertical one.

## step card
title: From a style sheet to utilities
kind: code
lang: html
check: script
minutes: 6

### concept
With hand-written CSS you invent a name, open another file, and write the declarations there:

```css
.profile-card { padding: 1.5rem; border-radius: 0.75rem; background: white; }
```

With utilities the declarations sit on the element, and there is no name to invent and no second file:

```html
<div class="rounded-xl bg-white p-6">
```

A few more names you need here:

- corners: `rounded-md` (6px), `rounded-lg` (8px), `rounded-xl` (12px), `rounded-full`;
- colours: a property, a hue and a shade from 50 to 950: `bg-slate-900`, `text-slate-400`, `border-slate-700`;
- `border` is a 1px border on every side; its colour is a second class;
- text sizes: `text-sm`, `text-base`, `text-lg`, `text-xl`, `text-2xl`.

### interview
I translate a design into utilities directly: padding, radius, background, border, type. The styles are next to the markup they change, so I don't invent class names, and deleting the element deletes its styles too.

### task
Style the card with classes only. This is the CSS it would have had:

- **the card** (`#card`): padding 1.5rem, border radius 0.75rem, background `slate-900`, a 1px border in `slate-700`, at most 24rem wide (`max-w-sm`);
- **the name** (`#name`): font size 1.25rem, weight 600, colour `white`;
- **the role** (`#role`): font size 0.875rem, colour `slate-400`, 0.25rem of space above it.

### hints
1. Go through the list one declaration at a time and ask which utility writes it. Six steps of spacing make 1.5rem.
2. A border needs two classes: one that draws it and one that colours it.
3. The text sizes have names, not numbers. The base size is 1rem; one name is smaller, two are larger before you reach 1.25rem or stop at it.

## step trade-offs
title: When it hurts
kind: predict
minutes: 4
answer: 1

### concept
**What you get**

- No names to invent, and no style sheet that only grows. Every rule in the output is used by a class in your files, so the CSS of a large app often stays in the tens of kilobytes.
- Changes are local. Editing one element can't break another page.
- One shared set of values. `p-4` and `p-5` exist, `p-[17px]` looks wrong in a review, so spacing and colours stay consistent.
- Media queries, hover and dark mode fit in the class list. An inline `style` can do none of them.

**What it costs**

- Long class lists. The markup is harder to scan, and a diff of one long line is hard to review.
- You need **components**. Without React, Vue or templates, the same twenty classes are copied around, and a change means editing every copy.
- A build step, and names to learn on top of CSS.
- It only styles elements **whose markup you control**.

A fair summary for an interview: it is a good fit for an app built from components by a team that wants consistency, and a poor fit for content you don't write yourself.

### interview
Tailwind helps most in a component-based app: styles live with the markup, the CSS stops growing, and the scale keeps a team consistent. The price is long class lists and a dependency on components, or you copy the same classes everywhere. It is a poor fit when I don't control the markup, such as HTML from a CMS or a third-party widget. There I write normal CSS, or use the typography plugin.

### prompt
In which of these places do utility classes help **least**?

### choices
1. A React dashboard where buttons and cards are shared components
2. The body of a blog post that arrives as an HTML string from a CMS
3. A page with a dark mode and three breakpoints
4. A prototype that changes every day

### why
You can't add classes to markup you don't write. For CMS content you style the elements inside a wrapper with normal CSS (or the `prose` classes of the official typography plugin). A dark mode and breakpoints are variants, components remove the repetition, and a prototype changes quickly because nothing else depends on it.
