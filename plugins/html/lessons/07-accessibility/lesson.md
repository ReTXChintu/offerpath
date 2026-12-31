---
id: accessibility
title: Accessibility: names, roles, ARIA and focus
order: 7
minutes: 22
interviewWeight: 3
topics: [html, accessibility, a11y, aria, wcag, keyboard, focus, contrast]
---

## concept
Assistive technology asks three questions about every control: **what is it** (its role), **what is it called** (its name) and **what state is it in**. Native HTML elements answer all three by themselves. Most accessibility bugs come from replacing them with divs and then trying to rebuild the answers by hand.

## step button-vs-div
title: A button, not a div with a click handler
kind: code
lang: html
check: script
minutes: 5

### concept
`<div onClick={save}>Save</div>` works with a mouse and with nothing else. Compare what each element gives you:

| | `<button>` | `<div onclick>` |
|---|---|---|
| Reached with Tab | yes | no |
| Activated with Enter and Space | yes | no |
| Announced as "button" | yes | no, just its text |
| `disabled` works | yes | no |
| Submits a form | yes | no |

To repair a div you would need `role="button"`, `tabindex="0"`, a `keydown` handler for both Enter and Space, and `aria-disabled`. That is five things to get right instead of one element.

The rule of thumb: **a link goes somewhere, a button does something.** An `<a href="#">` with a click handler is a button in disguise: it adds `#` to the URL and jumps to the top of the page.

A button whose only content is an icon or a symbol has no useful name ("black star"). Give it one with `aria-label`:

```html
<button type="button" aria-label="Save job">★</button>
```

### interview
I use a real button for actions and a link for navigation. A button is focusable, works with Enter and Space, is announced with its role and supports disabled, all for free. A clickable div has none of that, so keyboard and screen reader users cannot use it. Icon-only buttons get an accessible name with aria-label.

### task
The three actions on this job card only work with a mouse. Press Tab in the preview: nothing takes the focus except "Remove".

- "Apply" is a div and "★" is a span: make both real buttons;
- "★" needs a name that says what it does: call it "Save job";
- "Remove" is a link to `#` that runs code: it does something, it goes nowhere. Make it a button too.

Keep the `onclick` attributes on the new buttons.

### hints
1. For each action ask: does it take me to another page, or does it do something here?
2. The star is announced by its character name. An attribute can give the button a name without changing what is shown.
3. When you are done, the Tab key stops on three buttons and nothing else.

## step aria
title: No ARIA is better than bad ARIA
kind: code
lang: html
check: script
minutes: 6

### concept
ARIA attributes change what assistive technology is **told**. They add no behaviour: `role="button"` does not make a div focusable or clickable. That is why wrong ARIA is worse than none: the screen reader confidently announces something that is not true.

The first rule of ARIA: **if a native element does the job, use it** instead of adding a role to something else.

Where ARIA is wrong:

- **Redundant roles**: `<nav role="navigation">`, `<button role="button">`. The element already has that role.
- **A fake element**: `<div role="heading">` instead of `<h2>`.
- **A name that hides the visible text**: `<button aria-label="Submit">Apply now</button>`. A screen reader says "Submit", and someone using voice control says "click Apply now" and nothing happens (WCAG 2.5.3, Label in Name).
- **`aria-hidden="true"` on something focusable**: the Tab key lands on a control that the screen reader says does not exist.

Where ARIA is right, because HTML has nothing for it:

- `aria-current="page"` on the link to the current page;
- `aria-expanded="true|false"` on the button that opens a menu or an accordion;
- `aria-label` on a control with no visible text;
- `aria-describedby` and `aria-live` (from the forms lesson).

### interview
ARIA only changes what assistive technology is told, it adds no behaviour, so wrong ARIA is worse than none. I follow the first rule: use the native element when one exists. I use ARIA for what HTML cannot express, like aria-current, aria-expanded and aria-live, and I never put aria-hidden on focusable elements or an aria-label that contradicts the visible text.

### task
This header and page were "made accessible" with ARIA, and got worse. Fix them:

- remove the roles that repeat what the element already is (on the `<nav>` and on the menu button);
- the menu button is called "button": name it "Menu", and tell assistive technology that the menu is closed;
- "Jobs" is the current page, shown only by a class: say so with ARIA;
- "Frontend jobs" is a div pretending to be a heading: make it the page's real `<h1>`;
- the "Apply now" button is announced as "Submit": let its visible text be its name;
- the Help link is focusable but hidden from screen readers: stop hiding it.

### hints
1. Two of the fixes only delete an attribute, and one replaces an element. Start with those.
2. The state of a button that opens and closes something is an ARIA attribute that says whether it is expanded, with the value true or false.
3. The attribute for "this link is where you are now" starts with aria-current. Its value names what kind of thing is current.

## step focus-order
title: Focus order and a skip link
kind: code
lang: html
check: script
minutes: 6

### concept
The Tab key visits focusable elements **in DOM order**. That is the order you want: the same as the reading order.

`tabindex` changes it, and only two values are safe:

| Value | Meaning |
|---|---|
| `tabindex="0"` | put a custom control in the Tab order, at its place in the DOM |
| `tabindex="-1"` | focusable from code (`element.focus()`), but skipped by Tab |
| `tabindex="1"` or more | **never.** Those elements jump to the front of the whole page, in number order, and every later change breaks the order again |

Don't put `tabindex="0"` on things that are not controls (a card, a paragraph): it adds a stop where nothing can be done.

Keyboard users also need a way past the header. A **skip link** is the first focusable element on the page and jumps to the main content:

```html
<body>
  <a class="skip-link" href="#main">Skip to main content</a>
  <header>…</header>
  <main id="main" tabindex="-1">…</main>
```

The `tabindex="-1"` on `<main>` makes sure the focus really moves there in every browser. CSS usually hides the link until it is focused.

### interview
Focus order follows the DOM, so I keep the DOM in reading order and avoid positive tabindex, which pulls elements to the front and is impossible to maintain. I use tabindex 0 only for custom controls and minus 1 for elements I focus from code. A skip link as the first focusable element lets keyboard users jump past the navigation.

### task
Press Tab in the preview: the focus jumps around, because someone numbered the elements by hand.

- remove every positive `tabindex`, so the order follows the page;
- the job card is not a control: take it out of the Tab order;
- add a skip link as the first focusable element. Its text is "Skip to main content", it points at the `<main>` element, and the `<main>` can receive the focus from code.

### hints
1. You don't need to renumber anything. What is the Tab order when no element has a tabindex?
2. A skip link is an ordinary link to a place on the same page: its address is a hash followed by the id of its target.
3. The target needs that id, and the tabindex value that means "focusable from code, skipped by Tab".

## step contrast
title: Text people can read
kind: code
lang: html
check: script
minutes: 5

### concept
Light grey text on white looks elegant on a designer's monitor and is unreadable in sunlight, on a cheap screen, or with ageing eyes. WCAG puts a number on it, the **contrast ratio** between the text colour and what is behind it, from 1:1 (same colour) to 21:1 (black on white):

| Text | Level AA needs |
|---|---|
| normal text | **4.5:1** |
| large text (24 px and up, or 18.66 px and up when bold) | **3:1** |
| icons and the borders of controls | 3:1 |

Useful anchors: `#767676` on white is exactly 4.5:1. Anything lighter fails for normal text.

The ratio is computed from the colours the browser actually paints, so a text colour with alpha, or a background set on a parent, changes it. The checks here read the computed colours of your page.

In browser DevTools, the colour picker shows the ratio and marks the AA line, and Lighthouse lists failing elements.

### interview
WCAG AA requires a contrast ratio of at least 4.5 to 1 for normal text and 3 to 1 for large text and for interface components. I check it in DevTools or with Lighthouse, on the real computed colours, and I fix the design token rather than a single element.

### task
Three colours in this page's `<style>` fail AA. Change them until each text reaches **4.5:1** on its background:

- `.muted`, the grey note under the heading;
- `.btn`, white text on a light blue button: darken the background;
- `.badge`, orange text on a pale yellow badge.

The big price (`.price`, 28 px) already reaches the 3:1 that large text needs: leave it.

### hints
1. Contrast comes from the difference in lightness. To raise it, make the darker of the two colours darker, or the lighter one lighter.
2. On white, a grey passes for normal text once it is as dark as #767676.
3. For the button, keep the white text and choose a blue that is much darker than the current one.
